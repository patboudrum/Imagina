import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, stubFolderDialog, treeOutline, treeRow } from './helpers'

// Renommer depuis le menu contextuel (le champ de saisie doit garder le focus), puis ajouter
// des chapitres : un prologue ne décale pas la numérotation.

test('renommer par le menu contextuel : prologue, chapitres, épilogue', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Renommer')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()

    const rename = async (from: string, to: string): Promise<void> => {
      await treeRow(page, from).click({ button: 'right' })
      await page.getByRole('menuitem', { name: /Renommer/ }).click()
      await expect(page.getByTestId('outline-rename')).toBeFocused()
      await page.keyboard.type(to)
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('outline-rename')).toHaveCount(0)
    }

    await rename('Chapitre 1', 'Prologue')
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-chapter').click()
    expect(await treeOutline(page)).toEqual(['Prologue', 'Chapitre 1', 'Chapitre 2', 'Chapitre 3'])
    await rename('Chapitre 3', 'Épilogue')
    expect(await treeOutline(page)).toEqual(['Prologue', 'Chapitre 1', 'Chapitre 2', 'Épilogue'])

    // Échap annule sans rien changer.
    await treeRow(page, 'Chapitre 2').click({ button: 'right' })
    await page.getByRole('menuitem', { name: /Renommer/ }).click()
    await page.keyboard.type('Annulé')
    await page.keyboard.press('Escape')
    expect(await treeOutline(page)).toEqual(['Prologue', 'Chapitre 1', 'Chapitre 2', 'Épilogue'])
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})
