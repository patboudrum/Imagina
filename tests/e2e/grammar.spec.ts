import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, stubFolderDialog, treeRow, write } from './helpers'

// Correction française (phase 5) : Grammalecte dans un worker, soulignements, menu, dictionnaire.

const ENGINE_TIMEOUT = 20_000

const editorText = (page: Page): Promise<string> => page.getByTestId('editor-content').innerText()

test('correction : soulignements, menu, suggestion, dictionnaire personnel, réglages', async () => {
  test.setTimeout(90_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Correction')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()

    await write(page, 'Je suit content de voir Xyzqorn et du poisonn.')

    // Après une pause de frappe, orthographe (rouge) et grammaire (bleu) sont soulignées.
    const spelling = page.locator('.gc--spelling')
    const grammar = page.locator('.gc--grammar')
    await expect(grammar.filter({ hasText: 'suit' })).toBeVisible({ timeout: ENGINE_TIMEOUT })
    await expect(spelling.filter({ hasText: 'Xyzqorn' })).toBeVisible()
    await expect(spelling.filter({ hasText: 'poisonn' })).toBeVisible()

    // Le panneau de l'inspecteur les liste.
    await expect(page.getByTestId('grammar-count')).toContainText('remarques')

    // Clic droit sur un nom inventé : suggestions chargées, ajout au dictionnaire.
    await spelling.filter({ hasText: 'Xyzqorn' }).click({ button: 'right' })
    await expect(page.getByTestId('context-menu-header')).toContainText('Xyzqorn')
    await page.getByTestId('menu-add-word').click()
    await expect(spelling.filter({ hasText: 'Xyzqorn' })).toHaveCount(0)
    await expect(spelling.filter({ hasText: 'poisonn' })).toBeVisible()

    // Clic droit sur une erreur de grammaire : on applique la suggestion.
    await grammar.filter({ hasText: 'suit' }).click({ button: 'right' })
    await expect(page.getByTestId('context-menu-header')).toContainText('Conjugaison')
    await page.getByRole('menuitem', { name: 'suis', exact: true }).click()
    await expect.poll(() => editorText(page)).toContain('Je suis content')
    await expect(grammar.filter({ hasText: 'suis' })).toHaveCount(0)

    // La suggestion d'orthographe corrige le mot.
    await spelling.filter({ hasText: 'poisonn' }).click({ button: 'right' })
    await expect(page.getByRole('menuitem', { name: 'poisson', exact: true })).toBeVisible({
      timeout: ENGINE_TIMEOUT
    })
    await page.getByRole('menuitem', { name: 'poisson', exact: true }).click()
    await expect.poll(() => editorText(page)).toContain('du poisson.')
    await expect(spelling).toHaveCount(0)

    // Le dictionnaire personnel est visible dans le dialogue.
    await page.getByTestId('grammar-open-dialog').click()
    await expect(page.getByTestId('grammar-words')).toContainText('Xyzqorn')
    await page.getByTestId('grammar-dialog-close').click()

    // Couper la correction pour le projet retire les soulignements, la rallumer les remet.
    await write(page, ' Un autre poisonn.')
    await expect(spelling.filter({ hasText: 'poisonn' })).toBeVisible({ timeout: ENGINE_TIMEOUT })
    await page.getByTestId('grammar-project-toggle').uncheck()
    await expect(page.locator('.gc')).toHaveCount(0)
    await expect(page.getByTestId('grammar-off')).toBeVisible()
    await page.getByTestId('grammar-project-toggle').check()
    await expect(spelling.filter({ hasText: 'poisonn' })).toBeVisible({ timeout: ENGINE_TIMEOUT })

    // Les soulignements ne sont pas enregistrés dans le texte : ni dans l'éditeur, ni dans la base.
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})

test('correction : le dictionnaire et les règles ignorées survivent à la réouverture du projet', async () => {
  test.setTimeout(90_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Persistance')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Je suit avec Zarvolkien.')

    const spelling = page.locator('.gc--spelling')
    const grammar = page.locator('.gc--grammar')
    await expect(spelling.filter({ hasText: 'Zarvolkien' })).toBeVisible({
      timeout: ENGINE_TIMEOUT
    })

    // Mot ajouté par le dialogue, règle ignorée par le menu.
    await page.getByTestId('grammar-open-dialog').click()
    await page.getByTestId('grammar-word-input').fill('Zarvolkien')
    await page.getByTestId('grammar-word-add').click()
    await expect(page.getByTestId('grammar-words')).toContainText('Zarvolkien')
    await page.getByTestId('grammar-dialog-close').click()
    await expect(spelling.filter({ hasText: 'Zarvolkien' })).toHaveCount(0)

    await grammar.filter({ hasText: 'suit' }).click({ button: 'right' })
    await page.getByTestId('menu-ignore-rule').click()
    await expect(grammar.filter({ hasText: 'suit' })).toHaveCount(0)
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

    // Fermeture puis réouverture du projet.
    await page.getByTestId('close-project').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Persistance ouvert/ })
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await treeRow(page, 'Scène 1').click()

    // Ni le mot ajouté ni l'erreur de la règle ignorée ne reviennent.
    await write(page, ' Encore Zarvolkien et je suit.')
    await page.getByTestId('grammar-open-dialog').click()
    await expect(page.getByTestId('grammar-words')).toContainText('Zarvolkien')
    await expect(page.getByTestId('grammar-rules')).toBeVisible()
    await page.getByTestId('grammar-dialog-close').click()
    // Laisse le temps à une éventuelle vérification, puis constate l'absence de soulignement.
    await page.waitForTimeout(2500)
    await expect(page.locator('.gc--spelling').filter({ hasText: 'Zarvolkien' })).toHaveCount(0)
    await expect(page.locator('.gc--grammar').filter({ hasText: 'suit' })).toHaveCount(0)

    // Réactiver la règle fait revenir la remarque.
    await page.getByTestId('grammar-open-dialog').click()
    await page.getByTestId('grammar-rule-reactivate').first().click()
    await page.getByTestId('grammar-dialog-close').click()
    await expect(page.locator('.gc--grammar').filter({ hasText: 'suit' }).first()).toBeVisible({
      timeout: ENGINE_TIMEOUT
    })
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})
