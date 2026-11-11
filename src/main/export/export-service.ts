import { statSync } from 'node:fs'
import {
  EXPORT_LIMITS,
  FORMAT_EXTENSION,
  effectiveOptions,
  isPlainFormat,
  type ExportOptions,
  type ExportPreview
} from '@shared/export'
import { AppError } from '@shared/errors'
import { writeFileAtomic } from '../data/atomic-file'
import { sanitizeFolderName } from '../data/project-folder'
import { writeDocx } from './docx'
import { writeEpub } from './epub'
import { escapeHtml, renderHtmlDocument } from './html'
import type { CoverImage } from './image'
import { BOOK_WORDS } from './labels'
import { buildBook, truncateBook, type Book, type ExportSource } from './model'
import { renderMarkdown, renderText } from './text'
import { writeZipAtomic } from './zip-writer'

/** Composition d'un export (sans Electron) : livre, aperçu, écriture des formats non PDF. */

export function coverDataUrl(cover: CoverImage | null): string | null {
  return cover ? `data:${cover.mime};base64,${cover.data.toString('base64')}` : null
}

/** Livre à exporter ; lève `nothing-to-export` si rien ne correspond au périmètre et aux filtres. */
export function composeBook(source: ExportSource, options: ExportOptions): Book {
  const book = buildBook(source, options, BOOK_WORDS)
  if (book.scenes === 0) throw new AppError('nothing-to-export')
  return book
}

/** Nom de fichier proposé : « Titre.ext » (« Titre (brouillon).ext » pour un brouillon). */
export function suggestedFileName(source: ExportSource, options: ExportOptions): string {
  const base = sanitizeFolderName(source.meta.title)
  const suffix = options.mode === 'draft' ? ' (brouillon)' : ''
  return `${base}${suffix}.${FORMAT_EXTENSION[options.format]}`
}

/** Aperçu : les premières scènes seulement, dans un document HTML autonome (jamais de script). */
export function renderPreview(
  source: ExportSource,
  options: ExportOptions,
  cover: CoverImage | null
): ExportPreview {
  const effective = effectiveOptions(options)
  const whole = buildBook(source, options, BOOK_WORDS)
  const book = truncateBook(whole, EXPORT_LIMITS.previewScenes)
  const note = book.truncated
    ? `Aperçu : seules les ${EXPORT_LIMITS.previewScenes} premières scènes sont montrées.`
    : undefined
  if (whole.scenes === 0) return { html: '', words: 0, scenes: 0, truncated: false }

  let html: string
  if (isPlainFormat(options.format)) {
    const text = options.format === 'md' ? renderMarkdown(book, options) : renderText(book, options)
    html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"/><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"/><style>body{margin:0;padding:16px;background:#fff;color:#111}pre{white-space:pre-wrap;word-wrap:break-word;font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;margin:0}</style></head><body><pre>${escapeHtml(text)}${note ? `\n\n— ${escapeHtml(note)}` : ''}</pre></body></html>`
  } else {
    html = renderHtmlDocument(book, effective, {
      target: 'preview',
      coverDataUrl: coverDataUrl(cover),
      truncatedNote: note
    })
  }
  return { html, words: whole.words, scenes: whole.scenes, truncated: book.truncated }
}

/** HTML destiné à l'impression PDF. */
export function renderPdfHtml(
  book: Book,
  options: ExportOptions,
  cover: CoverImage | null
): string {
  return renderHtmlDocument(book, effectiveOptions(options), {
    target: 'pdf',
    coverDataUrl: coverDataUrl(cover)
  })
}

/** Écrit un export autre que PDF (atomique). Retourne la taille du fichier. */
export function writeExportFile(
  path: string,
  book: Book,
  options: ExportOptions,
  cover: CoverImage | null
): number {
  const effective = effectiveOptions(options)
  switch (options.format) {
    case 'txt':
      writeFileAtomic(path, renderText(book, effective))
      break
    case 'md':
      writeFileAtomic(path, renderMarkdown(book, effective))
      break
    case 'html':
      writeFileAtomic(
        path,
        renderHtmlDocument(book, effective, { target: 'html', coverDataUrl: coverDataUrl(cover) })
      )
      break
    case 'docx':
      writeZipAtomic(path, (zip) => writeDocx(zip, book, effective, cover))
      break
    case 'epub':
      writeZipAtomic(path, (zip) => writeEpub(zip, book, effective, cover))
      break
    case 'pdf':
      throw new AppError('invalid-input')
  }
  return statSync(path).size
}
