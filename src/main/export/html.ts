import {
  PAGE_DIMENSIONS_MM,
  SEPARATOR_TEXT,
  effectiveOptions,
  isPagedFormat,
  type ExportOptions,
  type FontFamilyKey
} from '@shared/export'
import { EXPORT_WORDS, sceneLabel } from './labels'
import { tocEntries, type Block, type Book, type BookItem, type BookScene, type Run } from './model'

/**
 * HTML de l'export. Le même balisage (XHTML bien formé : balises fermées, entités numériques)
 * sert au format HTML, à l'aperçu, au PDF (imprimé par Chromium) et aux chapitres de l'EPUB.
 */

export type HtmlTarget = 'html' | 'preview' | 'pdf' | 'epub'

/** Caractères interdits en XML 1.0 : retirés (un seul suffit à rendre un XHTML ou un DOCX illisible). */
// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu

export function escapeHtml(text: string): string {
  return text
    .replace(INVALID_XML, '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
}

export const FONT_STACKS: Record<FontFamilyKey, string> = {
  serif: '"Liberation Serif", "Times New Roman", Times, "DejaVu Serif", serif',
  sans: '"Liberation Sans", Arial, Helvetica, "DejaVu Sans", sans-serif',
  mono: '"Liberation Mono", "Courier New", Courier, "DejaVu Sans Mono", monospace'
}

const GENERIC_FAMILY: Record<FontFamilyKey, string> = {
  serif: 'serif',
  sans: 'sans-serif',
  mono: 'monospace'
}

// ───────────────────────── Blocs ─────────────────────────

function runHtml(run: Run): string {
  if (run.br) return '<br/>'
  let out = escapeHtml(run.text)
  if (run.underline) out = `<u>${out}</u>`
  if (run.italic) out = `<em>${out}</em>`
  if (run.bold) out = `<strong>${out}</strong>`
  return out
}

export function runsHtml(runs: readonly Run[]): string {
  return runs.map(runHtml).join('')
}

export function blocksHtml(blocks: readonly Block[], separator: string): string {
  return blocks
    .map((block): string => {
      switch (block.t) {
        case 'p':
          return `<p>${runsHtml(block.runs)}</p>`
        case 'h': {
          // Les intertitres du texte restent sous les titres de parties / chapitres.
          const tag = `h${3 + block.level}`
          return `<${tag} class="inner">${runsHtml(block.runs)}</${tag}>`
        }
        case 'quote':
          return `<blockquote>${blocksHtml(block.blocks, separator)}</blockquote>`
        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul'
          const items = block.items.map((b) => `<li>${blocksHtml(b, separator)}</li>`).join('')
          return `<${tag}>${items}</${tag}>`
        }
        case 'break':
          return separator
      }
    })
    .join('\n')
}

export function separatorHtml(options: ExportOptions): string {
  const kind = effectiveOptions(options).style.sceneSeparator
  if (kind === 'rule') return '<hr class="sep"/>'
  if (kind === 'blank') return '<p class="sep sep-blank">&#160;</p>'
  return `<p class="sep">${escapeHtml(SEPARATOR_TEXT[kind])}</p>`
}

export function headingHtml(
  item: Extract<BookItem, { type: 'heading' }>,
  options: ExportOptions
): string {
  const { content } = effectiveOptions(options)
  const tag = `h${item.level}`
  const meta: string[] = []
  if (content.status && item.status) {
    meta.push(
      `<p class="meta"><strong>${EXPORT_WORDS.status}</strong> : ${escapeHtml(item.status)}</p>`
    )
  }
  if (content.synopsis && item.synopsis.trim()) {
    meta.push(
      `<p class="meta"><strong>${EXPORT_WORDS.synopsis}</strong> : ${escapeHtml(item.synopsis.trim())}</p>`
    )
  }
  if (content.notes && item.notes.trim()) {
    meta.push(
      `<p class="meta"><strong>${EXPORT_WORDS.notes}</strong> : ${escapeHtml(item.notes.trim())}</p>`
    )
  }
  return `<${tag} id="h-${item.id}" class="${item.kind}">${escapeHtml(item.text)}</${tag}>${meta.join('')}`
}

export function sceneHtml(
  scene: BookScene,
  options: ExportOptions,
  withSeparator: boolean
): string {
  const opts = effectiveOptions(options)
  const { content } = opts
  const sep = separatorHtml(opts)
  const parts: string[] = []
  const label = sceneLabel(scene.number, scene.title, content.sceneNumbers, content.sceneTitles)
  if (label) parts.push(`<h3 class="scene-title">${escapeHtml(label)}</h3>`)
  if (content.status && scene.status) {
    parts.push(
      `<p class="meta"><strong>${EXPORT_WORDS.status}</strong> : ${escapeHtml(scene.status)}</p>`
    )
  }
  if (content.synopsis && scene.synopsis.trim()) {
    parts.push(
      `<p class="meta"><strong>${EXPORT_WORDS.synopsis}</strong> : ${escapeHtml(scene.synopsis.trim())}</p>`
    )
  }
  if (content.notes && scene.notes.trim()) {
    parts.push(
      `<p class="meta"><strong>${EXPORT_WORDS.notes}</strong> : ${escapeHtml(scene.notes.trim())}</p>`
    )
  }
  parts.push(blocksHtml(scene.blocks, sep))
  return `${withSeparator ? sep : ''}<section class="scene" id="s-${scene.id}">${parts.join('\n')}</section>`
}

/** Corps du livre : titres et scènes, avec un séparateur entre deux scènes consécutives. */
export function itemsHtml(items: readonly BookItem[], options: ExportOptions): string {
  const out: string[] = []
  let previousWasScene = false
  for (const item of items) {
    if (item.type === 'heading') {
      out.push(headingHtml(item, options))
      previousWasScene = false
    } else {
      out.push(sceneHtml(item.scene, options, previousWasScene))
      previousWasScene = true
    }
  }
  return out.join('\n')
}

export function tocHtml(book: Book): string {
  const entries = tocEntries(book)
  if (entries.length === 0) return ''
  const lines = entries
    .map((h) => `<li class="l${h.level}"><a href="#h-${h.id}">${escapeHtml(h.text)}</a></li>`)
    .join('\n')
  return `<nav class="toc" id="toc"><h2 class="toc-title">${EXPORT_WORDS.toc}</h2>\n<ul>\n${lines}\n</ul></nav>`
}

export function titlePageHtml(book: Book): string {
  const author = book.author.trim()
  return `<section class="title-page"><p class="book-title">${escapeHtml(book.title)}</p>${
    author ? `<p class="author">${EXPORT_WORDS.by} ${escapeHtml(author)}</p>` : ''
  }</section>`
}

// ───────────────────────── Feuille de style ─────────────────────────

/** Texte de l'en-tête courant selon le réglage (titre, ou auteur et titre). */
export function runningHeaderText(
  book: Pick<Book, 'title' | 'author'>,
  options: ExportOptions
): string {
  const { style } = effectiveOptions(options)
  if (style.runningHeader === 'title') return book.title
  if (style.runningHeader === 'author-title') {
    return [book.author.trim(), book.title].filter(Boolean).join(' — ')
  }
  return ''
}

function cssString(text: string): string {
  return `"${text.replace(/[\\"]/gu, '\\$&').replace(/[\r\n]+/gu, ' ')}"`
}

/** Pages du PDF : taille, marges, numéro de page et en-tête courant (boîtes de marge CSS). */
function pdfPageCss(options: ExportOptions, headerText: string): string {
  const { style } = effectiveOptions(options)
  const page = PAGE_DIMENSIONS_MM[style.pageSize]
  const small = `font-family: ${FONT_STACKS.sans.replace(/"/gu, "'")}; font-size: 8.5pt; color: #444;`
  const boxes: string[] = []
  if (style.pageNumbers) boxes.push(`@bottom-center { content: counter(page); ${small} }`)
  if (headerText)
    boxes.push(`@top-center { content: ${cssString(headerText)}; ${small} font-style: italic; }`)
  return `
@page { size: ${page.width}mm ${page.height}mm; margin: ${style.marginMm}mm; ${boxes.join(' ')} }
@page front { margin: ${style.marginMm}mm; @top-center { content: none; } @bottom-center { content: none; } }
.cover, .title-page { page: front; }
`
}

export function buildCss(rawOptions: ExportOptions, target: HtmlTarget, headerText = ''): string {
  const { style } = effectiveOptions(rawOptions)
  const stack = target === 'epub' ? GENERIC_FAMILY[style.fontFamily] : FONT_STACKS[style.fontFamily]
  const page = PAGE_DIMENSIONS_MM[style.pageSize]
  const indent = style.paragraphIndent ? '1.4em' : '0'
  const align = style.justify ? 'justify' : 'left'
  const css: string[] = []

  const bodyFont = target === 'epub' ? '' : `font-size: ${style.fontSize}pt;`
  css.push(`
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: ${stack}; ${bodyFont} line-height: ${style.lineHeight}; margin: 0; color: #111; background: #fff; }
p { margin: 0; text-indent: ${indent}; text-align: ${align}; orphans: 2; widows: 2; hyphens: auto; }
section.scene > p:first-child, h1 + section.scene > p:first-child, p.meta, p.sep { text-indent: 0; }
p.meta { font-family: ${FONT_STACKS.sans.replace(/"/gu, "'")}; font-size: 0.8em; line-height: 1.35; margin: 0.4em 0; padding: 0.35em 0.6em; background: #f1efe9; border-left: 3px solid #b9b2a2; text-align: left; }
blockquote { margin: 0.8em 0 0.8em 1.6em; }
blockquote p { text-indent: 0; }
ul, ol { margin: 0.6em 0; padding-left: 2em; }
li p { text-indent: 0; }
em { font-style: italic; } strong { font-weight: bold; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; font-weight: bold; text-indent: 0; text-align: left; break-after: avoid; page-break-after: avoid; }
h1 { font-size: 1.7em; margin: 2.4em 0 1.2em; text-align: center; }
h2 { font-size: 1.35em; margin: 2em 0 1em; text-align: center; }
h3.scene-title { font-size: 0.95em; margin: 1.4em 0 0.4em; text-align: left; font-family: ${FONT_STACKS.sans.replace(/"/gu, "'")}; color: #555; }
h4.inner, h5.inner, h6.inner { font-size: 1.05em; margin: 1.2em 0 0.5em; }
p.sep { text-align: center; margin: 1.2em 0; break-inside: avoid; }
p.sep-blank { margin: 0.8em 0; }
hr.sep { border: 0; border-top: 1px solid #888; width: 30%; margin: 1.4em auto; }
.title-page { text-align: center; padding-top: 28%; break-after: page; page-break-after: always; }
.title-page .book-title { font-size: 2.4em; font-weight: bold; text-indent: 0; text-align: center; line-height: 1.2; }
.title-page .author { font-size: 1.3em; margin-top: 1.4em; text-indent: 0; text-align: center; }
.cover { text-align: center; break-after: page; page-break-after: always; }
.cover img { max-width: 100%; max-height: 96vh; }
nav.toc { break-after: page; page-break-after: always; }
nav.toc h2.toc-title { margin-top: 0.5em; }
nav.toc ul { list-style: none; padding: 0; margin: 0; }
nav.toc li { margin: 0.35em 0; text-indent: 0; }
nav.toc li.l2 { padding-left: 1.5em; }
nav.toc a { color: inherit; text-decoration: none; }
`)
  if (style.chapterPageBreak && target !== 'epub') {
    css.push(`
h1.part, h2.chapter, h1.chapter { break-before: page; page-break-before: always; }
`)
  }
  if (target === 'epub') {
    css.push(`
h1, h2 { margin-top: 1.5em; }
h1.part, h2.chapter, h1.chapter { margin-top: 3em; }
`)
  }
  if (target === 'preview') {
    // Les formats paginés montrent une feuille à l'échelle (en millimètres) ; les autres, une colonne de lecture.
    const paged = isPagedFormat(rawOptions.format)
    css.push(`
body { background: #d9d6ce; padding: 16px 16px; }
.sheet { box-sizing: border-box; width: ${paged ? `${page.width}mm` : '640px'}; margin: 0 auto; padding: ${paged ? `${style.marginMm}mm` : '32px'}; background: #fff; box-shadow: 0 2px 14px rgba(0,0,0,0.25); }
.title-page, .cover, nav.toc { break-after: auto; }
.title-page { padding: 2rem 0 3rem; }
nav.toc { margin-bottom: 2rem; }
h1.part, h2.chapter, h1.chapter { break-before: auto; border-top: 1px dashed #c8c3b6; padding-top: 1.2em; }
.cover img { max-height: 70vh; }
`)
  }
  if (target === 'html') {
    css.push(`
body { max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
.title-page, .cover, nav.toc { break-after: auto; }
.title-page { padding: 4rem 0 3rem; }
h1.part, h2.chapter, h1.chapter { break-before: auto; }
`)
  }
  if (target === 'pdf') css.push(pdfPageCss(rawOptions, headerText))
  if (target === 'preview' || target === 'pdf') {
    css.push(`
.watermark { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-35deg); font-size: 14vw; font-weight: bold; letter-spacing: 0.1em; color: rgba(120, 120, 120, 0.16); pointer-events: none; z-index: 0; white-space: nowrap; font-family: ${FONT_STACKS.sans.replace(/"/gu, "'")}; }
`)
  }
  return css.join('\n')
}

// ───────────────────────── Document complet ─────────────────────────

export interface HtmlContext {
  target: 'html' | 'preview' | 'pdf'
  /** Couverture sous forme d'URL `data:` (null : aucune). */
  coverDataUrl: string | null
  /** Aperçu tronqué : message affiché en fin de document. */
  truncatedNote?: string
}

export function renderHtmlDocument(
  book: Book,
  rawOptions: ExportOptions,
  ctx: HtmlContext
): string {
  const options = effectiveOptions(rawOptions)
  const { content } = options
  const body: string[] = []
  if (content.watermark && ctx.target !== 'html') {
    body.push(`<div class="watermark" aria-hidden="true">${EXPORT_WORDS.draft}</div>`)
  }
  if (content.watermark && ctx.target === 'html') {
    body.push(`<p class="meta"><strong>${EXPORT_WORDS.draft}</strong></p>`)
  }
  if (content.cover && ctx.coverDataUrl) {
    body.push(
      `<section class="cover"><img src="${ctx.coverDataUrl}" alt="${EXPORT_WORDS.cover}"/></section>`
    )
  }
  if (content.titlePage) body.push(titlePageHtml(book))
  if (content.toc) body.push(tocHtml(book))
  body.push(`<main>${itemsHtml(book.items, options)}</main>`)
  if (ctx.truncatedNote) body.push(`<p class="meta">${escapeHtml(ctx.truncatedNote)}</p>`)

  const inner =
    ctx.target === 'preview' ? `<div class="sheet">${body.join('\n')}</div>` : body.join('\n')
  // La page n'a aucun script ni ressource externe : une CSP stricte le garantit à l'ouverture.
  return `<!doctype html>
<html lang="${escapeHtml(book.language)}">
<head>
<meta charset="utf-8"/>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="author" content="${escapeHtml(book.author)}"/>
<title>${escapeHtml(book.title)}</title>
<style>${buildCss(options, ctx.target, runningHeaderText(book, options))}</style>
</head>
<body>
${inner}
</body>
</html>
`
}
