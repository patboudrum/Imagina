import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launch, stubFolderDialog, treeOutline, write } from './helpers'

// Import (phase 12b) : manuscrit Markdown avec aperçu et découpage, puis restauration d'une
// archive ZIP du projet (boîtes de dialogue natives remplacées).

const SHOTS = process.env['IMAGINA_SHOTS'] ?? ''

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

/** Les boîtes « Ouvrir » natives répondent tour à tour avec ces chemins. */
async function stubOpenQueue(app: ElectronApplication, paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, queue) => {
    const answers = [...queue]
    dialog.showOpenDialog = (() => {
      const next = answers.shift()
      return Promise.resolve(
        next === undefined
          ? { canceled: true, filePaths: [] }
          : { canceled: false, filePaths: [next] }
      )
    }) as typeof dialog.showOpenDialog
  }, paths)
}

test('import d’un manuscrit Markdown, puis restauration d’une archive', async () => {
  test.setTimeout(180_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const filesDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-files-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Phare')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Texte déjà présent.')
    await saved(page)

    // ── Import ──
    const manuscript = join(filesDir, 'roman.md')
    writeFileSync(
      manuscript,
      '# Le départ\n\nIl pleuvait ce matin-là.\n\n* * *\n\nElle partit sans un mot.\n\n# Le retour\n\nFin du voyage.\n'
    )
    await stubOpenQueue(app, [manuscript])
    await page.getByTestId('import-open').click()
    const dialog = page.getByTestId('import-dialog')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('import-file')).toContainText('roman.md')
    await expect(page.getByTestId('import-row')).toHaveCount(5)
    await expect(page.getByTestId('import-totals')).toContainText(
      '2 chapitres · 3 scènes · 12 mots'
    )

    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'import-dialog.png') })

    // Écarter « Le retour » (case du second chapitre), puis tout remettre.
    const rows = page.getByTestId('import-row')
    await rows.nth(3).getByRole('checkbox').uncheck()
    await expect(page.getByTestId('import-totals')).toContainText('1 chapitre · 2 scènes · 9 mots')
    await rows.nth(3).getByRole('checkbox').check()

    // Ne plus couper aux séparateurs : deux scènes au lieu de trois.
    await page.getByTestId('import-breaks').uncheck()
    await expect(page.getByTestId('import-totals')).toContainText('2 chapitres · 2 scènes')
    await page.getByTestId('import-breaks').check()
    await expect(page.getByTestId('import-totals')).toContainText('3 scènes')

    await page.getByTestId('import-apply').click()
    await expect(dialog).toBeHidden()
    const outline = await treeOutline(page)
    expect(outline).toContain('Le départ')
    expect(outline).toContain('Le retour')
    expect(outline.filter((t) => t.includes('Scène 1')).length).toBeGreaterThanOrEqual(2)
    // L'existant est intact et précède l'import.
    expect(outline.indexOf('Chapitre 1')).toBeLessThan(outline.indexOf('Le départ'))

    // Le texte importé s'ouvre dans l'éditeur.
    await page.locator('[role="treeitem"]', { hasText: 'Le retour' }).first().click()
    await page.locator('[role="treeitem"]', { hasText: 'Scène 1' }).last().click()
    await expect(page.getByTestId('editor-content')).toContainText('Fin du voyage.')

    // Un fichier d'un format non pris en charge est refusé avec un message.
    const oldFormat = join(filesDir, 'ancien.doc')
    writeFileSync(oldFormat, 'pas du docx')
    await stubOpenQueue(app, [oldFormat])
    await page.getByTestId('import-open').click()
    await expect(page.getByTestId('error-banner')).toContainText('.docx')
    await expect(page.getByTestId('import-dialog')).toBeHidden()

    // ── Archive puis restauration ──
    await saved(page)
    await page.getByTestId('nav-export').click()
    const zip = join(filesDir, 'phare.zip')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = (() =>
        Promise.resolve({ canceled: false, filePath: target })) as typeof dialog.showSaveDialog
    }, zip)
    await page.getByTestId('export-archive').click()
    await expect(page.getByTestId('archive-done')).toBeVisible()

    await page.getByTestId('close-project').click()
    const restoreDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-restore-'))
    await stubOpenQueue(app, [zip, restoreDir])
    await page.getByTestId('restore-archive').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    expect(readdirSync(restoreDir)).toEqual(['Le Phare.imagina'])
    await page.getByTestId('nav-cartable').click()
    const restored = await treeOutline(page)
    expect(restored).toContain('Le départ')
    expect(restored).toContain('Chapitre 1')

    // Une archive illisible est refusée sans rien créer.
    await page.getByTestId('close-project').click()
    const junk = join(filesDir, 'faux.zip')
    writeFileSync(junk, 'ceci n’est pas une archive')
    const emptyDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-empty-'))
    await stubOpenQueue(app, [junk, emptyDir])
    await page.getByTestId('restore-archive').click()
    await expect(page.getByTestId('error-banner')).toContainText('archive')
    expect(readdirSync(emptyDir)).toEqual([])
  } finally {
    await app.close()
  }
})
