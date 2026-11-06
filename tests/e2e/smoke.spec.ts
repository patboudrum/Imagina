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
    const text = page.getByTestId('draft-text')
    await expect(text).toBeVisible()
    await text.fill('Il pleuvait sur Aval.\n\n— Entrez, dit-elle.')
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
    await page.getByRole('button', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('draft-text')).toHaveValue(/Il pleuvait sur Aval/)

    // Nouvelle écriture, puis arrêt brutal du processus (SIGKILL) une fois enregistrée
    await page
      .getByTestId('draft-text')
      .fill('Il pleuvait sur Aval.\n\n— Entrez, dit-elle.\n\nTexte ajouté juste avant le plantage.')
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
    const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()))
    app.process().kill('SIGKILL')
    await exited

    // Relance : le plantage est détecté, aucun texte n'est perdu
    ;({ app, page } = await launch(userDataDir))
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Les Brumes/ })
      .first()
      .click()
    await expect(page.getByTestId('recovery-banner')).toBeVisible()
    await page.getByRole('button', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('draft-text')).toHaveValue(/Texte ajouté juste avant le plantage/)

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
    await page.getByTestId('draft-text').fill('Texte en attente au moment de fermer.')
    await app.close()

    ;({ app, page } = await launch(userDataDir))
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Fermeture/ })
      .first()
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await expect(page.getByTestId('recovery-banner')).toBeHidden()
    await page.getByRole('button', { name: /Scène 1/ }).click()
    await expect(page.getByTestId('draft-text')).toHaveValue(
      'Texte en attente au moment de fermer.'
    )
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})
