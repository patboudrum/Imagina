import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

// Lance l'application construite (npm run build) et vérifie le parcours de base.
test("l'application démarre et la navigation fonctionne", async () => {
  // Profil vierge : aucune préférence mémorisée par une exécution précédente.
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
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

  try {
    const page = await app.firstWindow()

    await expect(page.getByTestId('home-screen')).toBeVisible()
    await expect(page.getByText('Aucun projet récent pour le moment.')).toBeVisible()

    await page.getByTestId('enter-workspace').click()
    await expect(page.getByTestId('section-title')).toHaveText('Cartable')
    await page.getByTestId('nav-recherche').click()
    await expect(page.getByTestId('section-title')).toHaveText('Recherche')

    // Thème : le bouton fait défiler système → clair → sombre ; data-theme suit.
    await page.getByTestId('theme-toggle').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByTestId('theme-toggle').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    // Palette de commandes
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  } finally {
    await app.close()
    rmSync(userDataDir, { recursive: true, force: true })
  }
})
