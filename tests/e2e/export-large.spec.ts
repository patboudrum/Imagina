import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { ProjectSession } from '../../src/main/data/project-session'
import { launch } from './helpers'

// Gros manuscrit (≈ 150 000 mots, 150 scènes) : l'export PDF aboutit dans un délai raisonnable,
// l'interface reste réactive pendant l'aperçu, et le fichier contient tout le texte.

function paragraph(i: number): Record<string, unknown> {
  const words = ['la', 'forêt', 'brume', 'chevalier', 'épée', 'rivière', 'nuit', 'silence']
  const text = Array.from({ length: 80 }, (_, k) => words[(i + k) % words.length]).join(' ')
  return { type: 'paragraph', content: [{ type: 'text', text: `${text}.` }] }
}

test('export d’un gros manuscrit : PDF complet, aperçu limité', async () => {
  test.setTimeout(300_000)
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const outDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-out-'))

  const session = ProjectSession.create(projectsDir, {
    title: 'Le Grand Roman',
    author: 'A. Auteur',
    genre: '',
    kind: 'novel',
    synopsis: '',
    wordGoal: null
  })
  for (let c = 1; c <= 30; c++) {
    const chapter = session.createNode({
      kind: 'chapter',
      parentId: null,
      title: `Le chapitre ${c}`
    })
    for (let s = 1; s <= 5; s++) {
      const scene = session.createNode({
        kind: 'scene',
        parentId: chapter.id,
        title: `Scène ${c}.${s}`
      })
      const blocks = Array.from({ length: 12 }, (_, i) => paragraph(c * 100 + s * 10 + i))
      session.saveContent(scene.id, JSON.stringify({ type: 'doc', content: blocks }))
    }
  }
  const projectDir = session.dir
  session.close()

  const { app, page } = await launch(userDataDir)
  try {
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (() =>
        Promise.resolve({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
    }, projectDir)
    await page.getByTestId('open-project').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    await page.getByTestId('nav-export').click()
    const started = Date.now()
    await expect(page.getByTestId('export-count')).toContainText('150 scènes', { timeout: 30_000 })
    const previewMs = Date.now() - started
    await expect(page.getByTestId('export-count')).toContainText('144')
    // L'aperçu ne montre que le début, et le dit.
    await expect(page.getByText("L'aperçu ne montre que le début")).toBeVisible()

    const pdf = join(outDir, 'grand.pdf')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = (() =>
        Promise.resolve({ canceled: false, filePath: target })) as typeof dialog.showSaveDialog
    }, pdf)
    await page.getByTestId('opt-toc').check()
    const t0 = Date.now()
    await page.getByTestId('export-run').click()
    await expect(page.getByTestId('export-done')).toBeVisible({ timeout: 240_000 })
    const pdfMs = Date.now() - t0
    console.log(`aperçu : ${previewMs} ms ; PDF : ${pdfMs} ms ; ${statSync(pdf).size} octets`)
    expect(pdfMs).toBeLessThan(180_000)

    expect(readFileSync(pdf).subarray(0, 5).toString()).toBe('%PDF-')
    try {
      const info = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' })
      const pages = Number(/Pages:\s+(\d+)/u.exec(info)?.[1])
      console.log(`${pages} pages`)
      expect(pages).toBeGreaterThan(200)
      const last = execFileSync(
        'pdftotext',
        ['-enc', 'UTF-8', '-f', String(pages), '-l', String(pages), pdf, '-'],
        {
          encoding: 'utf8'
        }
      )
      expect(last).toContain('forêt')
      const first = execFileSync(
        'pdftotext',
        ['-enc', 'UTF-8', '-f', '1', '-l', '3', '-layout', pdf, '-'],
        {
          encoding: 'utf8'
        }
      )
      expect(first).toContain('Le chapitre 30')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  } finally {
    await app.close()
  }
})
