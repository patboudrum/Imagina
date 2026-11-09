import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, stubFolderDialog, write } from './helpers'

// Statistiques (phase 10) : écriture réelle → mots du jour, historique simulé → séries, calendrier,
// estimation de fin ; analyse du texte ; export CSV ; thèmes clair et sombre.

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

const SHOTS = process.env['IMAGINA_SHOTS'] ?? ''

function localDay(offset: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

test('statistiques : mots du jour, historique, texte, export CSV, thèmes', async () => {
  test.setTimeout(150_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const exportDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-export-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Phare')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(
      page,
      'Il pleut sur la lande. Le chevalier marche. Le chevalier voit la forêt.\nLa forêt est sombre, et le chevalier avance dans la forêt.'
    )
    await saved(page)

    // ── Vue Écriture : l'écrit du jour apparaît sans rien d'autre ──
    await page.getByTestId('nav-statistiques').click()
    await expect(page.getByTestId('stats-stage')).toBeVisible()
    await expect(page.getByTestId('kpi-today')).toContainText('24')
    await expect(page.getByTestId('kpi-streak')).toContainText('1 jour')
    await expect(page.getByTestId('bars-chart')).toBeVisible()

    // ── Historique simulé dans la base du projet (autre connexion SQLite) ──
    const projectDir = join(projectsDir, readdirSync(projectsDir)[0]!)
    const db = new DatabaseSync(join(projectDir, 'project.db'))
    db.exec('PRAGMA busy_timeout = 5000')
    const insertLog = db.prepare(
      `INSERT OR REPLACE INTO writing_log (day, words_added, words_removed, chars_added, chars_removed, updated_at)
       VALUES (?, ?, ?, ?, ?, 'x')`
    )
    const insertSession = db.prepare(
      `INSERT INTO writing_session (day, started_at, ended_at, active_seconds, words_added, words_removed, chars_added, chars_removed)
       VALUES (?, ?, ?, ?, ?, 0, ?, 0)`
    )
    for (let back = 1; back <= 150; back++) {
      if (back % 7 === 0 || back % 11 === 0) continue // jours de repos
      const words = 150 + ((back * 137) % 900)
      const day = localDay(-back)
      insertLog.run(day, words, back % 5 === 0 ? 60 : 0, words * 6, 0)
      insertSession.run(
        day,
        `${day}T09:00:00.000Z`,
        `${day}T10:00:00.000Z`,
        1800 + ((back * 61) % 1800),
        words,
        words * 6
      )
    }
    // Hier et avant-hier : valeurs connues pour le contrôle de l'export. Série attendue : aujourd'hui + 6 jours (repos le 7e).
    insertLog.run(localDay(-1), 500, 0, 3000, 0)
    insertLog.run(localDay(-2), 700, 0, 4200, 0)
    db.close()

    await page.getByTestId('nav-cartable').click()
    await page.getByTestId('nav-statistiques').click()
    await expect(page.getByTestId('kpi-streak')).toContainText('7 jours')
    // Objectif et date limite saisis dans la carte : estimation de fin et état
    await page.getByLabel('Objectif de mots du projet').fill('20000')
    await page.getByLabel('Objectif de mots du projet').press('Enter')
    await expect(page.getByTestId('goal-percent')).toContainText('%')
    await expect(page.getByTestId('goal-status')).toBeVisible()
    await page.getByLabel('Date limite').fill(localDay(30))
    await expect(page.getByTestId('goal-status')).toHaveAttribute('data-state', /on-track|late/u)
    await page.getByTestId('period-365d').click()
    await expect(page.getByTestId('heatmap-chart')).toBeVisible()

    // Info-bulle au survol d'une barre
    const bars = page.getByTestId('bars-chart').locator('svg')
    await bars.scrollIntoViewIfNeeded()
    const box = (await bars.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.6, box.y + 100)
    await expect(page.getByTestId('chart-tooltip')).toBeVisible()

    if (SHOTS) {
      await page.setViewportSize({ width: 1500, height: 1100 })
      await page.getByTestId('period-30d').click()
      await page.locator('.stats-body').evaluate((el) => (el.scrollTop = 0))
      await page.screenshot({ path: join(SHOTS, 'ecriture-clair.png') })
      await page.getByTestId('stats-view-writing').scrollIntoViewIfNeeded()
      await page.locator('.stats-body').evaluate((el) => (el.scrollTop = 99999))
      await page.screenshot({ path: join(SHOTS, 'ecriture-clair-bas.png') })
      await page.locator('.stats-body').evaluate((el) => (el.scrollTop = 0))
      await page.getByTestId('period-365d').click()
      await page.screenshot({ path: join(SHOTS, 'ecriture-annee-clair.png') })
      await page.getByTestId('theme-toggle').click()
      await page.getByTestId('theme-toggle').click()
    }

    // ── Vue Texte ──
    await page.getByTestId('stats-view-text').click()
    await expect(page.getByTestId('fig-words')).toContainText('24')
    await expect(page.getByTestId('frequent-words')).toContainText('chevalier')
    await page.getByTestId('show-repeats').check()
    await expect(page.getByTestId('repeats')).toBeVisible()

    // ── Vue Plan ──
    await page.getByTestId('stats-view-plan').click()
    await expect(page.getByTestId('plan-table')).toContainText('Chapitre')
    await expect(page.getByTestId('status-chart')).toBeVisible()

    // ── Export CSV (boîte de dialogue native remplacée) ──
    await page.getByTestId('stats-view-writing').click()
    const target = join(exportDir, 'journal.csv')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = (() =>
        Promise.resolve({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog
    }, target)
    await page.getByTestId('export-menu').click()
    await page.getByTestId('export-daily').click()
    await expect(page.getByText('Fichier enregistré.')).toBeVisible()
    const csv = readFileSync(target, 'utf8')
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('Jour;Ajoutés;Supprimés;Net;Cumul')
    expect(csv).toContain(`${localDay(-2)};700;0;700;`)

    // ── Thème sombre ──
    if (SHOTS) {
      await page.getByTestId('period-30d').click()
      for (let i = 0; i < 3; i++) {
        await page.getByTestId('theme-toggle').click()
        if ((await page.locator('html').getAttribute('data-theme')) === 'dark') break
      }
      await page.screenshot({ path: join(SHOTS, 'ecriture-sombre.png') })
      await page.getByTestId('stats-view-plan').click()
      await page.screenshot({ path: join(SHOTS, 'plan-sombre.png') })
      await page.getByTestId('stats-view-text').click()
      await page.screenshot({ path: join(SHOTS, 'texte-sombre.png') })
    }
  } finally {
    await app.close()
  }
})
