import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { listZipEntries } from '../../src/main/data/zip-reader'
import { launch, stubFolderDialog, write } from './helpers'

// Export (phase 11) : aperçu, brouillon et final, tous les formats (PDF imprimé par Chromium),
// modèles enregistrés, filtre de statuts, archive complète du projet.

const SHOTS = process.env['IMAGINA_SHOTS'] ?? ''

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

/** La boîte « Enregistrer sous » native est remplacée : elle répond avec ce chemin. */
async function stubSave(app: ElectronApplication, path: string): Promise<void> {
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = (() =>
      Promise.resolve({ canceled: false, filePath: target })) as typeof dialog.showSaveDialog
  }, path)
}

function hasTool(name: string): boolean {
  try {
    execFileSync('which', [name], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

test('export : aperçu, formats, brouillon, modèles, statuts, archive', async () => {
  test.setTimeout(240_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const outDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-out-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Phare')
    await page.getByLabel('Auteur').fill('M. Auteur')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Il dit : "Bonjour" ! Le vent souffle...')
    await saved(page)
    await page.getByTestId('add-scene').click()
    await write(page, 'La nuit tombe sur la lande.')
    await saved(page)

    // ── Aperçu ──
    await page.getByTestId('nav-export').click()
    await expect(page.getByTestId('export-stage')).toBeVisible()
    const frame = page.frameLocator('[data-testid="export-frame"]')
    await expect(frame.locator('body')).toContainText('Le Phare', { timeout: 15_000 })
    await expect(frame.locator('body')).toContainText('La nuit tombe sur la lande.')
    // Typographie française appliquée à l'export (guillemets, espace avant « ! », points de suspension).
    await expect(frame.locator('body')).toContainText('« Bonjour » ! Le vent souffle…')
    await expect(page.getByTestId('export-count')).toContainText('2 scènes')

    if (SHOTS) {
      await page.screenshot({ path: join(SHOTS, 'export-final.png') })
      await page.getByTestId('mode-draft').click()
      await page.getByTestId('opt-synopsis').check()
      await page.getByTestId('opt-sceneNumbers').check()
      await page.getByTestId('opt-watermark').check()
      await page.getByTestId('scope-selection').check()
      await expect(page.getByTestId('export-count')).toContainText('2 scènes', { timeout: 15_000 })
      await page.screenshot({ path: join(SHOTS, 'export-draft-selection.png') })
      await page.getByTestId('scope-all').check()
      await page.getByTestId('mode-final').click()
      await page
        .getByTestId('opt-synopsis')
        .uncheck()
        .catch(() => undefined)
    }

    // ── TXT ──
    const txt = join(outDir, 'phare.txt')
    await stubSave(app, txt)
    await page.getByTestId('format-txt').click()
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible()
    const text = readFileSync(txt, 'utf8')
    expect(text).toContain('LE PHARE')
    expect(text).toContain('par M. Auteur')
    expect(text).toContain('« Bonjour » ! Le vent souffle…')
    expect(text).toContain('* * *')

    // ── Markdown, HTML ──
    const md = join(outDir, 'phare.md')
    await stubSave(app, md)
    await page.getByTestId('format-md').click()
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible()
    expect(readFileSync(md, 'utf8')).toContain('# Le Phare')

    const html = join(outDir, 'phare.html')
    await stubSave(app, html)
    await page.getByTestId('format-html').click()
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible()
    expect(readFileSync(html, 'utf8')).toContain('<title>Le Phare</title>')

    // ── DOCX et EPUB ──
    const docx = join(outDir, 'phare.docx')
    await stubSave(app, docx)
    await page.getByTestId('format-docx').click()
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible()
    const docxNames = listZipEntries(readFileSync(docx)).map((e) => e.name)
    expect(docxNames).toContain('word/document.xml')

    const epub = join(outDir, 'phare.epub')
    await stubSave(app, epub)
    await page.getByTestId('format-epub').click()
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible()
    const epubNames = listZipEntries(readFileSync(epub)).map((e) => e.name)
    expect(epubNames[0]).toBe('mimetype')
    expect(epubNames).toContain('OEBPS/content.opf')

    // ── PDF (imprimé par Chromium) : final avec sommaire, puis brouillon annoté ──
    await page.getByTestId('format-pdf').click()
    await page.getByTestId('mode-final').click()
    await page.getByTestId('opt-toc').check()
    const pdf = join(outDir, 'phare.pdf')
    await stubSave(app, pdf)
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible({ timeout: 60_000 })
    const pdfBytes = readFileSync(pdf)
    expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-')
    expect(statSync(pdf).size).toBeGreaterThan(2000)
    if (hasTool('pdftotext')) {
      const out = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', pdf, '-'], {
        encoding: 'utf8'
      })
      expect(out).toContain('Le Phare')
      expect(out).toContain('Table des matières')
      expect(out).toContain('Il dit')
      // Numéro de page en pied (boîtes de marge CSS) ; absent de la page de titre.
      expect(out).toMatch(/\n\s*2\s*\n/u)
    }

    await page.getByTestId('mode-draft').click()
    await page.getByTestId('opt-synopsis').check()
    await page.getByTestId('opt-sceneNumbers').check()
    await page.getByTestId('opt-watermark').check()
    await expect(frame.locator('.watermark')).toHaveCount(1, { timeout: 15_000 })
    await expect(frame.locator('body')).toContainText('Scène 1')
    const draftPdf = join(outDir, 'phare-brouillon.pdf')
    await stubSave(app, draftPdf)
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible({ timeout: 60_000 })
    expect(readFileSync(draftPdf).subarray(0, 5).toString()).toBe('%PDF-')
    if (hasTool('pdftotext')) {
      const out = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', draftPdf, '-'], {
        encoding: 'utf8'
      })
      // Le filigrane est tourné : pdftotext le découpe lettre à lettre, on ne le cherche pas ici.
      expect(out).toContain('Scène 1')
    }
    await page.getByTestId('mode-final').click()

    // ── Modèles : enregistrer, appliquer, supprimer ──
    await page.getByTestId('format-epub').click()
    await page.getByTestId('template-new').click()
    await page.getByTestId('template-name').fill('Mon livre')
    await page.getByTestId('template-save').click()
    await expect(page.getByTestId('template-saved')).toBeVisible()
    await expect(page.getByTestId('export-nav')).toContainText('Mon livre')
    await page.getByTestId('template-builtin:plain').click()
    await expect(page.getByTestId('format-txt')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('export-nav').getByText('Mon livre').click()
    await expect(page.getByTestId('format-epub')).toHaveAttribute('aria-pressed', 'true')
    await page.locator('[data-testid^="template-delete-user"]').click()
    await page.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(page.getByTestId('export-nav')).not.toContainText('Mon livre')

    // ── Statuts : aucune scène ne correspond → état vide, export impossible ──
    await page.getByTestId('format-txt').click()
    await page.getByTestId('scope-status-1').check()
    await expect(page.getByTestId('export-empty')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('export-run')).toBeDisabled()
    await page.getByTestId('scope-status-1').uncheck()
    await expect(page.getByTestId('export-run')).toBeEnabled({ timeout: 15_000 })

    // ── Sélection d'une scène ──
    await page.getByTestId('scope-selection').check()
    const boxes = page.locator('[data-testid^="scope-node-"]')
    await boxes.first().uncheck() // le chapitre (donc ses deux scènes)
    await expect(page.getByTestId('export-empty')).toBeVisible({ timeout: 15_000 })
    await boxes.nth(1).check()
    await expect(page.getByTestId('export-count')).toContainText('1 scène', { timeout: 15_000 })

    if (SHOTS) {
      await page.getByTestId('format-pdf').click()
      await page.getByTestId('scope-all').check()
      for (let i = 0; i < 3; i++) {
        await page.getByTestId('theme-toggle').click()
        if ((await page.locator('html').getAttribute('data-theme')) === 'dark') break
      }
      await page.getByTestId('mode-draft').click()
      await page.getByTestId('opt-synopsis').check()
      await page.getByTestId('opt-sceneNumbers').check()
      await page.getByTestId('opt-watermark').check()
      await expect(frame.locator('.watermark')).toHaveCount(1, { timeout: 15_000 })
      await page.screenshot({ path: join(SHOTS, 'export-dark-draft.png') })
      await page.getByTestId('mode-final').click()
    }

    // ── Archive complète ──
    const zip = join(outDir, 'phare.zip')
    await stubSave(app, zip)
    await page.getByTestId('export-archive').click()
    await expect(page.getByTestId('archive-done')).toBeVisible()
    const names = listZipEntries(readFileSync(zip)).map((e) => e.name)
    expect(names).toContain('LISEZMOI.txt')
    expect(names).toContain('Le Phare.imagina/project.db')
    expect(names.some((n) => n.includes('/backups/'))).toBe(false)

    if (SHOTS)
      for (const f of [pdf, draftPdf, docx, epub, html])
        copyFileSync(f, join(SHOTS, f.split('/').pop()!))

    // Les fichiers ne sont écrits qu'à l'endroit choisi : aucun résidu temporaire.
    expect(readdirSync(outDir).filter((f) => /\.(partial|tmp)$/u.test(f))).toEqual([])
    expect(existsSync(join(outDir, 'phare.pdf'))).toBe(true)
  } finally {
    await app.close()
  }
})
