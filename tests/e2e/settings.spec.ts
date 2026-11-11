import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, stubFolderDialog } from './helpers'

// Paramètres (phase 12a) : section, réglages persistants, raccourcis personnalisés (clavier réel),
// réglages de sauvegarde (fichier de l'application), vérification d'intégrité.

const SHOTS = process.env['IMAGINA_SHOTS'] ?? ''

test('paramètres : réglages, raccourcis personnalisables, sauvegardes, intégrité', async () => {
  test.setTimeout(120_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  let { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Phare')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    // ── Raccourci par défaut : Ctrl+, ouvre les Paramètres ; Ctrl+1 revient au Cartable ──
    await page.keyboard.press('Control+,')
    await expect(page.getByTestId('settings-stage')).toBeVisible()
    await expect(page.getByTestId('section-title')).toHaveText('Paramètres')
    await page.keyboard.press('Control+1')
    await expect(page.getByTestId('section-title')).toHaveText('Cartable')
    await page.getByTestId('nav-parametres').click()

    // ── Apparence : thème ──
    await page.getByTestId('settings-theme-dark').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.getByTestId('settings-theme-light').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'settings-appearance.png') })

    // ── Éditeur : l'aperçu suit les réglages ──
    await page.getByTestId('settings-cat-editor').click()
    await page.getByTestId('settings-font').selectOption('inter')
    await page.getByLabel('Taille du texte').fill('24')
    await expect(page.locator('.settings-preview')).toHaveCSS('--editor-font-size', '24px')
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'settings-editor.png') })

    // ── Raccourcis : réaffecter « Aller à : Monde » à Alt+M avec le vrai clavier ──
    await page.getByTestId('settings-cat-shortcuts').click()
    await page.getByTestId('shortcut-add-goto-monde').click()
    await page.keyboard.press('Alt+M')
    await expect(page.getByTestId('shortcut-goto-monde')).toContainText('Alt+M')
    // Retire l'ancien (Ctrl+2) : il ne doit plus rien faire.
    await page
      .getByTestId('shortcut-goto-monde')
      .getByRole('button', { name: /Retirer Ctrl\+2/ })
      .click()
    await page.keyboard.press('Control+2')
    await expect(page.getByTestId('section-title')).toHaveText('Paramètres')
    await page.keyboard.press('Alt+M')
    await expect(page.getByTestId('section-title')).toHaveText('Monde')

    // Conflit : F11 est déjà pris ; la combinaison est refusée, rien ne change.
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-shortcuts').click()
    await page.getByTestId('shortcut-add-toggle-theme').click()
    await page.keyboard.press('Control+K')
    await expect(page.getByTestId('shortcut-conflict')).toContainText('Ctrl+K est déjà utilisé')
    // L'enregistrement n'a pas ouvert la palette.
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toHaveCount(0)
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'settings-shortcuts.png') })
    await page.getByRole('button', { name: 'Annuler' }).click()

    // La palette affiche les raccourcis courants.
    await page.keyboard.press('Control+K')
    await page.getByRole('combobox').fill('monde')
    await expect(page.getByRole('option', { name: /Aller à : Monde/ })).toContainText('Alt+M')
    await page.keyboard.press('Escape')

    // ── Sauvegardes : réglages écrits dans le dossier de l'application ──
    await page.getByTestId('settings-cat-backups').click()
    await page.getByTestId('settings-bk-interval').selectOption('30')
    await page.getByTestId('settings-bk-recent').selectOption('20')
    await expect
      .poll(() => {
        const file = join(userDataDir, 'settings.json')
        return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).backup : null
      })
      .toMatchObject({ autoIntervalMinutes: 30, keepRecent: 20, keepDailyDays: 14 })

    await page.getByTestId('settings-backup-now').click()
    await expect(page.getByText(/Dernière copie/)).toBeVisible()
    const projectDir = join(projectsDir, readdirSync(projectsDir)[0]!)
    await expect
      .poll(() => readdirSync(join(projectDir, 'backups')).filter((f) => f.endsWith('-manual.db')))
      .toHaveLength(1)

    await page.getByTestId('settings-check-integrity').click()
    await expect(page.getByTestId('settings-integrity-result')).toContainText(
      'Aucun problème détecté'
    )
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'settings-backups.png') })

    // ── Persistance : tout est retrouvé au redémarrage ──
    await app.close()
    ;({ app, page } = await launch(userDataDir))
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Le Phare/ })
      .first()
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.keyboard.press('Alt+M')
    await expect(page.getByTestId('section-title')).toHaveText('Monde')
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-backups').click()
    await expect(page.getByTestId('settings-bk-interval')).toHaveValue('30')
    await page.getByTestId('settings-cat-editor').click()
    await expect(page.getByTestId('settings-font')).toHaveValue('inter')

    // ── Tout rétablir ──
    await page.getByTestId('settings-cat-about').click()
    await expect(page.getByTestId('settings-version')).toContainText('IMAGINA 0.1.0')
    await page.getByTestId('settings-reset-all').click()
    await page.getByTestId('confirm-ok').click()
    await page.keyboard.press('Control+2')
    await expect(page.getByTestId('section-title')).toHaveText('Monde')
  } finally {
    await app.close()
  }
})
