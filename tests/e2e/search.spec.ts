import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, stubFolderDialog, treeRow, write } from './helpers'

// Recherche avancée (phase 8) : recherche globale, navigation, remplacement, annulation,
// recherches enregistrées, palette.

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

test('recherche : résultats, curseur sur l’occurrence, remplacement annulable, recherches enregistrées', async () => {
  test.setTimeout(120_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('La Quête')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    // Deux scènes avec du texte accentué et un mot en gras.
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'La forêt dort. Une Forêt sombre.')
    await page.keyboard.press('Enter')
    await write(page, 'Fin de la première.')
    await page.getByTestId('scene-title').fill('Clairière')
    await page.getByTestId('scene-title').blur()
    await saved(page)
    await page.getByTestId('add-scene').click()
    await write(page, 'Dans la foret, un cri.')
    await page.getByTestId('scene-title').fill('Cri')
    await page.getByTestId('scene-title').blur()
    await saved(page)

    // ── Ctrl+Maj+F : le panneau s'ouvre, sans bloquer l'éditeur ──
    await page.keyboard.press('Control+Shift+F')
    await expect(page.getByTestId('search-panel')).toBeVisible()
    await expect(page.getByTestId('search-input')).toBeFocused()
    await page.getByTestId('search-input').fill('foret')
    await expect(page.getByTestId('search-status')).toContainText('3 occurrences dans 2 éléments')
    // Les accents et la casse sont ignorés par défaut.
    await expect(page.getByTestId('search-hit')).toHaveCount(3)
    await expect(page.locator('.search-hit mark').first()).toHaveText('forêt')

    // « Respecter les accents » écarte les occurrences accentuées.
    await page.getByTestId('search-opt-matchAccents').click()
    await expect(page.getByTestId('search-status')).toContainText('1 occurrence dans 1 élément')
    await page.getByTestId('search-opt-matchAccents').click()
    await expect(page.getByTestId('search-status')).toContainText('3 occurrences')

    // ── Clic sur un résultat : la scène s'ouvre, l'occurrence est sélectionnée ──
    await page.getByTestId('search-hit').nth(1).click()
    await expect(page.getByTestId('scene-title')).toHaveValue('Clairière')
    await expect.poll(() => page.evaluate<string>('window.getSelection().toString()')).toBe('Forêt')
    // F3 passe à l'occurrence suivante (dans l'autre scène).
    await page.keyboard.press('F3')
    await expect(page.getByTestId('scene-title')).toHaveValue('Cri')
    await expect.poll(() => page.evaluate<string>('window.getSelection().toString()')).toBe('foret')

    // ── Expression régulière invalide : message, rien ne plante ──
    await page.getByTestId('search-opt-regex').click()
    await page.getByTestId('search-input').fill('(')
    await expect(page.getByTestId('search-status')).toContainText('expression régulière')
    await page.getByTestId('search-input').fill('f[oô]r[eê]t\\b')
    await expect(page.getByTestId('search-status')).toContainText('3 occurrences')
    await page.getByTestId('search-opt-regex').click()
    await page.getByTestId('search-input').fill('foret')

    // ── Remplacer : aperçu, décochage d'une occurrence, confirmation ──
    await page.getByTestId('search-replace-toggle').click()
    await page.getByTestId('search-replace-input').fill('bois')
    await expect(page.locator('.search-hit__new').first()).toHaveText('bois')
    await expect(page.getByTestId('search-replace-all')).toContainText('Remplacer 3 occurrences')
    await page.getByRole('checkbox', { name: 'Remplacer cette occurrence' }).last().uncheck()
    await expect(page.getByTestId('search-replace-all')).toContainText('Remplacer 2 occurrences')
    await page.getByTestId('search-replace-all').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remplacer' }).click()
    await expect(page.getByTestId('search-notice')).toContainText('2 occurrence(s) remplacée(s)')

    // Les deux occurrences cochées sont remplacées ; la 3e (décochée, scène « Cri ») est intacte.
    await expect(page.getByTestId('search-status')).toContainText('1 occurrence dans 1 élément')
    await treeRow(page, 'Clairière').click()
    await expect(page.getByTestId('editor-content')).toContainText('La bois dort. Une bois sombre.')
    await expect(page.getByTestId('editor-content')).toContainText('Fin de la première.')
    await treeRow(page, 'Cri').click()
    await expect(page.getByTestId('editor-content')).toContainText('Dans la foret, un cri.')

    // ── Annuler le remplacement ──
    await page.getByTestId('search-undo').first().click()
    await expect(page.getByTestId('search-notice')).toContainText('Remplacement annulé')
    await expect(page.getByTestId('search-status')).toContainText('3 occurrences')
    await treeRow(page, 'Clairière').click()
    await expect(page.getByTestId('editor-content')).toContainText(
      'La forêt dort. Une Forêt sombre.'
    )

    // ── Recherche enregistrée, puis relancée depuis la palette ──
    await page.getByTestId('search-replace-toggle').click()
    await page.getByTestId('search-saved-toggle').click()
    await page.getByTestId('search-saved-name').fill('Forêts')
    await page.getByTestId('search-saved-save').click()
    await expect(page.getByTestId('search-saved-run')).toContainText('Forêts')
    await page.getByTestId('search-input').fill('autre chose')
    await expect(page.getByTestId('search-status')).toContainText('Aucun résultat')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('search-panel')).toBeHidden()

    await page.keyboard.press('Control+k')
    await page
      .getByRole('combobox', { name: 'Tapez une commande…' })
      .fill('recherche enregistree forets')
    await page.getByRole('option', { name: 'Recherche enregistrée : Forêts' }).click()
    await expect(page.getByTestId('search-panel')).toBeVisible()
    await expect(page.getByTestId('search-input')).toHaveValue('foret')
    await expect(page.getByTestId('search-status')).toContainText('3 occurrences')

    // Un filtre du plan : seulement la scène « Cri ».
    await page.getByTestId('search-filters-toggle').click()
    await page.getByTestId('search-filter-under').selectOption({ label: ' Cri' })
    await expect(page.getByTestId('search-status')).toContainText('1 occurrence dans 1 élément')
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})

test('recherche : une expression catastrophique est interrompue sans geler l’application', async () => {
  test.setTimeout(90_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Piège')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-scene').click()
    await write(page, `${'a'.repeat(45)}b`)
    await saved(page)

    await page.getByTestId('open-search').click()
    await page.getByTestId('search-opt-regex').click()
    await page.getByTestId('search-input').fill('^(a+)+$')
    await expect(page.getByTestId('search-status')).toContainText('trop de temps', {
      timeout: 30_000
    })
    // L'application répond toujours.
    await page.getByTestId('search-opt-regex').click()
    await page.getByTestId('search-input').fill('aaa')
    await expect(page.getByTestId('search-status')).toContainText('occurrences')
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})
