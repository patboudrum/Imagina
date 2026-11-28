import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'

// Lance l'application construite (npm run build) et vérifie les parcours principaux.

async function launch(userDataDir: string): Promise<{ app: ElectronApplication; page: Page }> {
  // ELECTRON_RUN_AS_NODE (défini par les terminaux de VS Code) ferait démarrer Electron comme Node.
  const env = { ...process.env, ELECTRON_RENDERER_URL: '' } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await electron.launch({
    args: [
      join(process.cwd(), 'out/main/index.js'),
      `--user-data-dir=${userDataDir}`,
      '--no-sandbox'
    ],
    env
  })
  return { app, page: await app.firstWindow() }
}

/**
 * Arrêt brutal. Sous Linux, SIGKILL sur le processus principal suffit (les processus enfants de
 * Chromium meurent avec lui). Sous Windows, ils survivraient un instant et garderaient le profil
 * verrouillé : on tue donc tout l'arbre.
 */
function killProcessTree(child: ReturnType<ElectronApplication['process']>): void {
  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'])
  } else {
    child.kill('SIGKILL')
  }
}

/** Écrit à la fin de l'éditeur (frappe réelle : les règles de saisie s'appliquent). */
async function write(page: Page, text: string): Promise<void> {
  const editor = page.getByTestId('editor-content')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(text)
}

/** Les boîtes de dialogue natives ne sont pas pilotables : on les remplace côté processus principal. */
async function stubFolderDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = (() =>
      Promise.resolve({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
  }, folder)
}

test("l'application démarre et la navigation fonctionne", async () => {
  // Profil vierge : aucune préférence mémorisée par une exécution précédente.
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const { app, page } = await launch(userDataDir)

  try {
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await expect(page.getByText('Aucun projet récent pour le moment.')).toBeVisible()

    // Thème : le bouton fait défiler système → clair → sombre ; data-theme suit.
    await page.getByTestId('theme-toggle').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByTestId('theme-toggle').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  } finally {
    await app.close()
    rmSync(userDataDir, { recursive: true, force: true })
  }
})

test('crée un projet, écrit, ferme, rouvre ; survit à un arrêt brutal', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  let { app, page } = await launch(userDataDir)

  try {
    await stubFolderDialog(app, projectsDir)

    // Création
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Les Brumes d’Aval')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await expect(page.getByTestId('status-project')).toHaveText('Les Brumes d’Aval')

    // Plan et écriture
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await expect(page.getByTestId('editor-content')).toBeVisible()
    await write(page, 'Il pleuvait sur Aval.')
    await page.keyboard.press('Enter')
    await write(page, '— Entrez, dit-elle.')
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
    await expect(page.getByTestId('status-words')).toContainText('6 mots')

    // Fermeture propre puis réouverture depuis les projets récents
    await page.getByTestId('close-project').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await expect(page.getByTestId('recent-list')).toContainText('Les Brumes d’Aval')
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Les Brumes/ })
      .first()
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await expect(page.getByTestId('recovery-banner')).toBeHidden()
    await page.getByRole('treeitem', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('editor-content')).toContainText('Il pleuvait sur Aval')

    // Nouvelle écriture, puis arrêt brutal du processus (SIGKILL) une fois enregistrée
    await write(page, ' Texte ajouté juste avant le plantage.')
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
    const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()))
    killProcessTree(app.process())
    await exited

    // Relance : le plantage est détecté, aucun texte n'est perdu
    ;({ app, page } = await launch(userDataDir))
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Les Brumes/ })
      .first()
      .click()
    await expect(page.getByTestId('recovery-banner')).toBeVisible()
    await page.getByRole('treeitem', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('editor-content')).toContainText(
      'Texte ajouté juste avant le plantage'
    )

    // Palette de commandes
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})

test('la fermeture de la fenêtre enregistre le texte en attente (sans plantage détecté)', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  let { app, page } = await launch(userDataDir)

  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Fermeture')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-scene').click()
    // Écrit puis quitte immédiatement, avant la fin du délai d'enregistrement automatique.
    await write(page, 'Texte en attente au moment de fermer.')
    await app.close()

    ;({ app, page } = await launch(userDataDir))
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Fermeture/ })
      .first()
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await expect(page.getByTestId('recovery-banner')).toBeHidden()
    await page.getByRole('treeitem', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('editor-content')).toHaveText(
      'Texte en attente au moment de fermer.'
    )
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})

test('éditeur riche : mise en forme, typographie, compteurs, objectifs, affichage', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)

  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Éditeur')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-scene').click()
    const editor = page.getByTestId('editor-content')
    await expect(editor).toBeFocused()

    // Typographie française à la frappe
    await page.keyboard.type('Vraiment? Il dit "oui"... l\'heure : midi')
    await expect(editor).toHaveText('Vraiment\u202F? Il dit «\u202Foui\u202F»… l’heure\u00A0: midi')

    // Annuler ne défait que la correction d'espace d'une frappe, rétablir la restitue
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+Shift+z')
    await expect(editor).toContainText('midi')

    // Mise en forme : gras (raccourci), italique et souligné (barre d'outils), séparateur de scène
    await page.keyboard.press('Enter')
    await page.keyboard.press('Control+b')
    await page.keyboard.type('fort')
    await page.keyboard.press('Control+b')
    await page.getByTestId('tb-italic').click()
    await page.keyboard.type(' penché')
    await page.getByTestId('tb-italic').click()
    await page.getByTestId('tb-scene-break').click()
    await page.keyboard.type('Après la pause.')
    await expect(editor.locator('strong')).toHaveText('fort')
    await expect(editor.locator('em')).toHaveText('penché')
    await expect(editor.locator('[data-scene-break]')).toHaveCount(1)

    // Titre de niveau 2 via le sélecteur de style
    await page.getByTestId('tb-block').selectOption('h2')
    await expect(editor.locator('h2')).toContainText('Après la pause.')

    // Compteurs en direct
    await expect(page.getByTestId('stat-words')).toContainText(/\d+ mots/)
    await expect(page.getByTestId('stat-reading')).toContainText('min')

    // Objectif du jour : la progression apparaît dans la barre d'état
    await page.locator('#goal-input-day').fill('10')
    await page.locator('#goal-input-day').press('Enter')
    await expect(page.getByTestId('status-goal-day')).toBeVisible()
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

    // Affichage : la taille choisie s'applique au texte
    await page.getByTestId('tb-display').click()
    await page.locator('#ed-size').fill('24')
    await expect(editor).toHaveCSS('font-size', '24px')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('display-settings')).toBeHidden()

    // La mise en forme survit à la fermeture / réouverture du projet
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
    await page.getByTestId('close-project').click()
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Éditeur/ })
      .first()
      .click()
    await page.getByRole('treeitem', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('editor-content').locator('strong')).toHaveText('fort')
    await expect(page.getByTestId('editor-content').locator('[data-scene-break]')).toHaveCount(1)
    await expect(page.getByTestId('editor-content')).toContainText('Vraiment')
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})
