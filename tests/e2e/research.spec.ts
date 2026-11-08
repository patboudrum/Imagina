import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { makeDocx, PDF, PNG } from '../unit/data/research-helpers'
import { launch, stubFolderDialog, treeRow, write } from './helpers'

// Recherche – documentation (phase 7) : notes, adresses, citations, fichiers, dossiers,
// étiquettes, liens avec les scènes et panneau de référence à côté de l'éditeur.

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

async function newProject(page: Page, app: ElectronApplication, folder: string, title: string) {
  await stubFolderDialog(app, folder)
  await page.getByTestId('new-project').click()
  await page.getByTestId('field-title').fill(title)
  await page.getByTestId('create-project-submit').click()
  await expect(page.getByTestId('workspace')).toBeVisible()
}

test('Recherche : notes, adresse, citation, dossiers, étiquettes, liens et panneau de référence', async () => {
  test.setTimeout(120_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await newProject(page, app, projectsDir, 'Siège')

    // Une scène à lier, avec du texte.
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Les assiégeants hésitaient.')
    await saved(page)

    // ── Recherche : état vide puis une note ──
    await page.getByTestId('nav-recherche').click()
    await expect(page.getByTestId('research-empty')).toBeVisible()
    await page.getByTestId('research-new-note').click()
    await expect(page.getByTestId('research-item')).toBeVisible()
    await page.getByTestId('research-title').fill('Armes de siège')
    await page.getByTestId('research-body').fill('Le trébuchet lance un projectile de 90 kg.')
    await expect(page.getByTestId('research-list')).toContainText('Armes de siège')
    await expect(page.getByTestId('research-list')).toContainText('Le trébuchet lance')

    // ── Dossier : créé, attribué par l'inspecteur, filtre ──
    await page.getByTestId('research-manage-folders').click()
    await page.getByTestId('research-folder-new').fill('Histoire')
    await page.getByTestId('research-folder-add').click()
    await expect(page.locator('[data-testid^="research-folder-name-"]')).toHaveValue('Histoire')
    // Un doublon (casse différente) est refusé avec un message.
    await page.getByTestId('research-folder-new').fill('histoire')
    await page.getByTestId('research-folder-add').click()
    await expect(page.getByTestId('error-banner')).toContainText('existe déjà')
    await page.getByTestId('folders-done').click()
    await page.getByTestId('research-folder-select').selectOption({ label: 'Histoire' })
    await expect(page.getByTestId('research-folder-none')).toContainText('0')
    await page.getByTestId('research-folder-none').click()
    await expect(page.getByTestId('research-list')).not.toContainText('Armes de siège')
    await page.getByTestId('research-folder-all').click()
    await expect(page.getByTestId('research-list')).toContainText('Armes de siège')

    // ── Étiquette du projet ──
    await page.getByTestId('research-manage-tags').click()
    await page.getByTestId('label-new-name').fill('Moyen Âge')
    await page.getByTestId('label-add').click()
    await page.getByRole('button', { name: 'Terminé', exact: true }).click()
    await page.locator('[data-testid^="research-tag-"]').first().click()
    await expect(page.locator('[data-testid^="research-tag-"]').first()).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await page.locator('[data-testid^="research-filter-tag-"]').first().click()
    await expect(page.getByTestId('research-list')).toContainText('Armes de siège')
    await page.locator('[data-testid^="research-filter-tag-"]').first().click()

    // ── Adresse web : normalisée, refusée si elle n'est pas http(s) ──
    await page.getByTestId('research-new-url').click()
    await page.getByTestId('research-title').fill('Article sur les trébuchets')
    await page.getByTestId('research-url').fill('javascript:alert(1)')
    await page.getByTestId('research-url').blur()
    await expect(page.getByTestId('research-url-error')).toBeVisible()
    await page.getByTestId('research-url').fill('exemple.fr/trebuchet')
    await page.getByTestId('research-url').blur()
    await expect(page.getByTestId('research-url-error')).toHaveCount(0)
    await expect(page.getByTestId('research-url')).toHaveValue('https://exemple.fr/trebuchet')
    await page.getByTestId('research-body').fill('Résumé de l’article.')
    await expect(page.getByTestId('research-list')).toContainText('exemple.fr')
    // « Ouvrir » passe par le navigateur du système (ici simulé).
    await app.evaluate(({ shell }) => {
      ;(globalThis as Record<string, unknown>)['opened'] = []
      shell.openExternal = (async (url: string) => {
        ;((globalThis as Record<string, unknown>)['opened'] as string[]).push(url)
      }) as typeof shell.openExternal
    })
    await page.getByTestId('research-open-url').click()
    await expect
      .poll(() => app.evaluate(() => (globalThis as Record<string, unknown>)['opened']))
      .toEqual(['https://exemple.fr/trebuchet'])

    // ── Citation ──
    await page.getByTestId('research-new-quote').click()
    await page.getByTestId('research-title').fill('Sur la guerre')
    await page.getByTestId('research-body').fill('Il faut que la guerre ait un but.')
    await page.getByTestId('research-source').fill('Clausewitz, De la guerre')
    await expect(page.getByTestId('research-list')).toContainText('Clausewitz')

    // Recherche dans la liste (accents et casse ignorés), tri.
    await page.getByTestId('research-search').fill('TREBUCHET')
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(2)
    await page.getByTestId('research-search').fill('')
    await page.getByTestId('research-kind-filter').selectOption('quote')
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(1)
    await page.getByTestId('research-kind-filter').selectOption('')
    await page.getByTestId('research-sort').selectOption('title')
    await expect(page.locator('[data-testid^="research-row-"]').first()).toContainText(
      'Armes de siège'
    )

    // ── Lien avec la scène, puis panneau de référence à côté de l'éditeur ──
    await page
      .locator('[data-testid^="research-row-"]')
      .filter({ hasText: 'Armes de siège' })
      .click()
    await page.getByTestId('research-link-add').selectOption({ label: 'Scène 1' })
    await expect(page.getByTestId('research-link')).toContainText('Scène 1')

    await page.getByTestId('nav-cartable').click()
    await expect(page.getByTestId('linked-research-row')).toContainText('Armes de siège')
    await page.getByTestId('linked-research-pin').click()
    await expect(page.getByTestId('reference-panel')).toBeVisible()
    await expect(page.getByTestId('reference-text')).toContainText('projectile de 90 kg')
    // L'éditeur reste utilisable et ne perd rien pendant que le panneau est ouvert.
    await expect(page.getByTestId('editor-content')).toContainText('Les assiégeants hésitaient.')
    await write(page, ' Le trébuchet tira.')
    await saved(page)
    // Le panneau liste d'abord les documents liés à la scène.
    await expect(page.getByTestId('reference-select').locator('optgroup').first()).toHaveAttribute(
      'label',
      'Liés à cette scène'
    )
    await page.getByTestId('reference-select').selectOption({ label: 'Sur la guerre' })
    await expect(page.getByTestId('reference-content')).toContainText('Il faut que la guerre')
    await expect(page.getByTestId('reference-content')).toContainText('Clausewitz')
    await page.getByTestId('reference-close').click()
    await expect(page.getByTestId('reference-panel')).toHaveCount(0)
    await expect(page.getByTestId('editor-content')).toContainText('Le trébuchet tira.')

    // ── Réouverture : tout est conservé ──
    await page.getByTestId('close-project').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Siège ouvert/ })
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await treeRow(page, 'Scène 1').click()
    await expect(page.getByTestId('linked-research-row')).toContainText('Armes de siège')
    await page.getByTestId('nav-recherche').click()
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(3)
    await page
      .locator('[data-testid^="research-row-"]')
      .filter({ hasText: 'Armes de siège' })
      .click()
    await expect(page.getByTestId('research-body')).toHaveValue(
      'Le trébuchet lance un projectile de 90 kg.'
    )
    await expect(page.getByTestId('research-folder-select')).toHaveValue(/\d+/)

    // ── Corbeille : restauration, puis suppression définitive avec confirmation ──
    await page.getByTestId('research-trash').click()
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(2)
    await page.getByTestId('research-trash-toggle').click()
    await page.locator('[data-testid^="research-restore-"]').click()
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(3)
    await expect(page.getByTestId('research-body')).toHaveValue(
      'Le trébuchet lance un projectile de 90 kg.'
    )
    await page.getByTestId('research-trash').click()
    await page.locator('[data-testid^="research-purge-"]').click()
    await page.getByTestId('confirm-ok').click()
    await expect(page.getByTestId('research-trash-section')).toHaveCount(0)
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(2)
    // Les liens de ce document ont disparu avec lui.
    await page.getByTestId('nav-cartable').click()
    await expect(page.getByTestId('linked-research-row')).toHaveCount(0)
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})

test('Recherche : fichiers importés (image, PDF, texte, Markdown, Word), glisser-déposer', async () => {
  test.setTimeout(120_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const filesDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-files-'))
  const files = {
    'carte.png': PNG,
    'traité.pdf': PDF,
    'notes.txt': Buffer.from('Un texte brut.\nDeux lignes.'),
    'plan.md': Buffer.from('# Titre du plan\n\n- premier\n- **second**\n'),
    'Armes.docx': makeDocx()
  }
  const paths = Object.entries(files).map(([name, data]) => {
    const path = join(filesDir, name)
    writeFileSync(path, data)
    return path
  })
  const { app, page } = await launch(userDataDir)
  try {
    await newProject(page, app, projectsDir, 'Fichiers')
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await page.getByTestId('nav-recherche').click()

    // Import par la boîte de dialogue native (remplacée), plusieurs fichiers à la fois.
    await app.evaluate(({ dialog }, list) => {
      dialog.showOpenDialog = (() =>
        Promise.resolve({ canceled: false, filePaths: list })) as typeof dialog.showOpenDialog
    }, paths)
    await page.getByTestId('research-import').click()
    await expect(page.getByTestId('import-report')).toContainText('5 documents ajoutés')
    await expect(page.locator('[data-testid^="research-row-"]')).toHaveCount(5)
    const assets = join(projectsDir, 'Fichiers.imagina', 'assets', 'research')
    expect(readdirSync(assets)).toHaveLength(5)

    const row = (title: string) =>
      page.locator('[data-testid^="research-row-"]').filter({ hasText: title })

    // Image : aperçu et zoom.
    await row('carte').click()
    await expect(page.getByTestId('research-image')).toBeVisible()
    await page.getByTestId('image-zoom-actual').click()
    await expect(page.getByTestId('image-zoom-value')).toHaveText('100 %')
    await page.getByTestId('image-zoom-in').click()
    await expect(page.getByTestId('image-zoom-value')).toHaveText('150 %')
    await page.getByTestId('image-zoom-fit').click()
    await page.getByTestId('research-caption').fill('Carte du royaume')
    await expect(row('carte')).toContainText('Carte du royaume')

    // PDF : visionneuse intégrée, page dessinée, texte sélectionnable.
    await row('traité').click()
    await expect(page.getByTestId('pdf-viewer')).toBeVisible()
    await expect(page.getByTestId('pdf-page-count')).toHaveText('/ 1', { timeout: 20_000 })
    await expect(page.locator('.research-item .textLayer')).toContainText('Bonjour', {
      timeout: 20_000
    })
    const painted = await page.getByTestId('pdf-canvas').evaluate((c) => {
      const canvas = c as unknown as { width: number; height: number }
      return canvas.width > 0 && canvas.height > 0
    })
    expect(painted).toBe(true)

    // Texte, Markdown (rendu), Word (texte, titre, entités décodées).
    await row('notes').click()
    await expect(page.getByTestId('research-preview')).toContainText('Deux lignes.')
    await row('plan').click()
    await expect(page.getByTestId('markdown-view').locator('h1')).toHaveText('Titre du plan')
    await expect(page.getByTestId('markdown-view').locator('li')).toHaveCount(2)
    await expect(page.getByTestId('markdown-view').locator('strong')).toHaveText('second')
    await row('Armes').click()
    await expect(page.getByTestId('docx-view').locator('h1')).toHaveText('Les armes de siège')
    await expect(page.getByTestId('docx-view')).toContainText('90 kg & plus.')

    // Le fichier peut être montré dans le gestionnaire de fichiers (simulé), jamais exécuté.
    await app.evaluate(({ shell }) => {
      ;(globalThis as Record<string, unknown>)['revealed'] = []
      shell.showItemInFolder = ((path: string) => {
        ;((globalThis as Record<string, unknown>)['revealed'] as string[]).push(path)
      }) as typeof shell.showItemInFolder
    })
    await page.getByTestId('research-reveal').click()
    await expect
      .poll(() => app.evaluate(() => (globalThis as Record<string, unknown>)['revealed']))
      .toHaveLength(1)

    // Glisser-déposer d'un fichier du système sur la zone centrale.
    const dataTransfer = await page.evaluateHandle(() => {
      // Les types DOM ne font pas partie de la configuration des tests e2e (processus Node).
      const dom = globalThis as unknown as {
        DataTransfer: new () => { items: { add: (file: unknown) => void } }
      }
      const dt = new dom.DataTransfer()
      dt.items.add(new File(['Texte déposé'], 'déposé.txt', { type: 'text/plain' }))
      return dt
    })
    await page.dispatchEvent('[data-testid=research-stage]', 'dragenter', { dataTransfer })
    await expect(page.getByTestId('research-drop')).toBeVisible()
    await page.dispatchEvent('[data-testid=research-stage]', 'drop', { dataTransfer })
    await expect(page.getByTestId('import-report')).toContainText('1 document ajouté')
    await expect(row('déposé')).toBeVisible()
    expect(readdirSync(assets)).toHaveLength(6)
    // L'application n'a pas été remplacée par le fichier déposé.
    await expect(page.getByTestId('workspace')).toBeVisible()

    // Un fichier déposé ailleurs que sur une zone prévue ne change rien.
    await page.getByTestId('nav-cartable').click()
    await page.dispatchEvent('[data-testid=workspace]', 'drop', { dataTransfer })
    await expect(page.getByTestId('workspace')).toBeVisible()
    expect(readdirSync(assets)).toHaveLength(6)

    // PDF et image dans le panneau de référence, à côté de l'éditeur.
    await page.getByTestId('nav-recherche').click()
    await row('traité').click()
    await page.getByTestId('research-pin').click()
    await expect(page.getByTestId('reference-panel')).toBeVisible()
    await expect(page.getByTestId('reference-panel').getByTestId('pdf-canvas')).toBeVisible({
      timeout: 20_000
    })
    await expect(page.getByTestId('reference-panel').locator('.textLayer')).toContainText(
      'Bonjour',
      {
        timeout: 20_000
      }
    )
    await page.getByTestId('reference-select').selectOption({ label: 'carte' })
    await expect(page.getByTestId('reference-panel').getByTestId('research-image')).toBeVisible()

    // Suppression définitive : le fichier est mis de côté (pas détruit), la base est sauvegardée.
    await page.getByTestId('nav-recherche').click()
    await row('notes').click()
    await page.getByTestId('research-trash').click()
    await page.getByTestId('research-trash-toggle').click()
    await page.locator('[data-testid^="research-purge-"]').click()
    await page.getByTestId('confirm-ok').click()
    await expect(row('notes')).toHaveCount(0)
    expect(readdirSync(assets)).toHaveLength(5)
    const trash = join(projectsDir, 'Fichiers.imagina', 'assets', 'trash')
    expect(existsSync(trash) && readdirSync(trash).length).toBe(1)
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
    rmSync(filesDir, { recursive: true, force: true })
  }
})
