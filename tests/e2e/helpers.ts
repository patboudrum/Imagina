import { join } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

/** Lance l'application construite (npm run build) avec un profil et un dossier de projets donnés. */
export async function launch(
  userDataDir: string
): Promise<{ app: ElectronApplication; page: Page }> {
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
export async function stubFolderDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = (() =>
      Promise.resolve({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
  }, folder)
}

/** Écrit à la fin de l'éditeur (frappe réelle : les règles de saisie s'appliquent). */
export async function write(page: Page, text: string): Promise<void> {
  const editor = page.getByTestId('editor-content')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(text)
}

/** Ligne de l'arborescence portant ce titre. */
export function treeRow(page: Page, title: string): ReturnType<Page['locator']> {
  return page
    .locator('[role="treeitem"]', { hasText: title })
    .first()
    .locator('.outline__row')
    .first()
}

/** Titres de l'arborescence dans l'ordre d'affichage, avec leur profondeur. */
export async function treeOutline(page: Page): Promise<string[]> {
  return page.locator('[role="treeitem"]').evaluateAll((items) =>
    items.map((li) => {
      const level = li.getAttribute('aria-level') ?? '1'
      const title = li.querySelector('.outline__title')?.textContent ?? ''
      return `${'-'.repeat(Number(level) - 1)}${title}`
    })
  )
}
