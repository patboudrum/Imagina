// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTENT,
  DEFAULT_OPTIONS,
  EXPORT_FORMATS,
  type ExportOptions
} from '@shared/export'
import { ProjectSession } from '../../../src/main/data/project-session'
import {
  composeBook,
  renderPreview,
  writeExportFile
} from '../../../src/main/export/export-service'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from '../data/helpers'

registerTmpCleanup()

describe('export : gros manuscrit (300 000 mots, 300 scènes)', () => {
  it('compose et écrit chaque format (hors PDF) en un temps raisonnable', () => {
    const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    const words = ['la', 'forêt', 'brume', 'chevalier', 'épée', 'rivière', 'nuit', 'silence']
    const paragraph = Array.from({ length: 80 }, (_, i) => words[i % words.length]).join(' ')
    const doc = JSON.stringify({
      type: 'doc',
      content: Array.from({ length: 12 }, () => ({
        type: 'paragraph',
        content: [{ type: 'text', text: `${paragraph}. « Oui » !` }]
      }))
    })
    for (let c = 0; c < 60; c++) {
      const chapter = session.createNode({
        kind: 'chapter',
        parentId: null,
        title: `Chapitre ${c + 1}`
      })
      for (let s = 0; s < 5; s++) {
        const scene = session.createNode({
          kind: 'scene',
          parentId: chapter.id,
          title: `S${c}.${s}`
        })
        session.saveContent(scene.id, doc)
      }
    }
    const source = session.getExportSource()
    const timings: string[] = []
    for (const format of EXPORT_FORMATS.filter((f) => f !== 'pdf')) {
      const options: ExportOptions = {
        ...DEFAULT_OPTIONS,
        format,
        content: { ...DEFAULT_CONTENT, toc: true }
      }
      const started = performance.now()
      const book = composeBook(source, options)
      const path = join(tmpDir(), `grand.${format}`)
      writeExportFile(path, book, options, null)
      const ms = Math.round(performance.now() - started)
      timings.push(`${format} ${ms} ms`)
      expect(book.scenes).toBe(300)
      expect(book.words).toBeGreaterThan(290_000)
      expect(ms).toBeLessThan(10_000)
    }
    const started = performance.now()
    const preview = renderPreview(source, DEFAULT_OPTIONS, null)
    const previewMs = Math.round(performance.now() - started)
    timings.push(`aperçu ${previewMs} ms`)
    expect(preview.truncated).toBe(true)
    expect(preview.scenes).toBe(300)
    expect(previewMs).toBeLessThan(5_000)
    console.log(timings.join(' · '))
    session.close()
  })
})
