import { randomUUID } from 'node:crypto'
import { effectiveOptions, type ExportOptions } from '@shared/export'
import { buildCss, escapeHtml, itemsHtml, titlePageHtml } from './html'
import type { CoverImage } from './image'
import { EXPORT_WORDS } from './labels'
import { tocEntries, type Book, type BookItem } from './model'
import type { ZipWriter } from './zip-writer'

/**
 * EPUB 3 : un fichier XHTML par partie et par chapitre, document de navigation, table NCX pour
 * les anciennes liseuses, couverture et métadonnées. Tout est du XHTML bien formé (vérifié par
 * les tests avec un analyseur XML).
 */

type Heading = Extract<BookItem, { type: 'heading' }>

interface Chunk {
  file: string
  title: string
  html: string
  heading: Heading | null
}

const XHTML_HEAD = (language: string, title: string, cssHref: string): string =>
  `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeHtml(language)}" lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" type="text/css" href="${cssHref}"/>
</head>`

function page(book: Book, title: string, body: string, cssHref: string): string {
  return `${XHTML_HEAD(book.language, title, cssHref)}
<body>
${body}
</body>
</html>
`
}

function splitChunks(book: Book, options: ExportOptions): Chunk[] {
  const chunks: Chunk[] = []
  let current: { heading: Heading | null; items: BookItem[] } | null = null
  const flush = (): void => {
    if (!current) return
    const n = String(chunks.length + 1).padStart(3, '0')
    const title = current.heading?.text ?? book.title
    chunks.push({
      file: `text/c${n}.xhtml`,
      title,
      heading: current.heading,
      html: itemsHtml(current.items, options)
    })
    current = null
  }
  for (const item of book.items) {
    if (item.type === 'heading') {
      flush()
      current = { heading: item, items: [item] }
    } else {
      current ??= { heading: null, items: [] }
      current.items.push(item)
    }
  }
  flush()
  return chunks
}

function navXhtml(book: Book, chunks: Chunk[], hasTitle: boolean): string {
  const entries: { href: string; text: string; level: number }[] = []
  for (const chunk of chunks) {
    if (chunk.heading) {
      entries.push({ href: chunk.file, text: chunk.heading.text, level: chunk.heading.level })
    }
  }
  if (entries.length === 0) {
    const first = hasTitle ? 'title.xhtml' : (chunks[0]?.file ?? 'title.xhtml')
    entries.push({ href: first, text: book.title, level: 1 })
  }
  // Les chapitres se rangent sous la partie qui les précède.
  const lines: string[] = []
  let openPart = false
  for (const e of entries) {
    const hasParts = entries.some((x) => x.level === 1) && entries.some((x) => x.level === 2)
    if (hasParts && e.level === 1) {
      if (openPart) lines.push('</ol></li>')
      lines.push(`<li><a href="${e.href}">${escapeHtml(e.text)}</a><ol>`)
      openPart = true
    } else {
      lines.push(`<li><a href="${e.href}">${escapeHtml(e.text)}</a></li>`)
    }
  }
  if (openPart) lines.push('</ol></li>')
  return `${XHTML_HEAD(book.language, EXPORT_WORDS.toc, 'style.css')}
<body>
<nav epub:type="toc" id="toc"><h1 class="toc-title">${EXPORT_WORDS.toc}</h1>
<ol>
${lines.join('\n')}
</ol></nav>
</body>
</html>
`
}

function ncx(book: Book, uid: string, chunks: Chunk[], hasTitle: boolean): string {
  const points: { src: string; text: string }[] = chunks
    .filter((c) => c.heading)
    .map((c) => ({ src: c.file, text: c.title }))
  if (points.length === 0) {
    points.push({
      src: hasTitle ? 'title.xhtml' : (chunks[0]?.file ?? 'title.xhtml'),
      text: book.title
    })
  }
  const nav = points
    .map(
      (p, i) =>
        `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${escapeHtml(p.text)}</text></navLabel><content src="${p.src}"/></navPoint>`
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>${escapeHtml(book.title)}</text></docTitle>
<navMap>
${nav}
</navMap>
</ncx>
`
}

export function writeEpub(
  zip: ZipWriter,
  book: Book,
  rawOptions: ExportOptions,
  cover: CoverImage | null,
  now: Date = new Date()
): void {
  const options = effectiveOptions(rawOptions)
  const { content } = options
  const uid = `urn:uuid:${randomUUID()}`
  const withCover = content.cover && cover !== null
  const chunks = splitChunks(book, options)
  const hasTitle = content.titlePage

  // Le fichier `mimetype` : premier, sans compression, sans champ supplémentaire (exigence EPUB).
  zip.addFile('mimetype', 'application/epub+zip', { store: true })
  zip.addFile(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>
`
  )
  zip.addFile('OEBPS/style.css', buildCss(options, 'epub'))

  const manifest: string[] = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
    '<item id="css" href="style.css" media-type="text/css"/>'
  ]
  const spine: string[] = []

  if (withCover && cover) {
    zip.addFile(`OEBPS/images/cover.${cover.ext}`, cover.data, { store: true })
    manifest.push(
      `<item id="cover-image" href="images/cover.${cover.ext}" media-type="${cover.mime}" properties="cover-image"/>`,
      '<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>'
    )
    zip.addFile(
      'OEBPS/cover.xhtml',
      page(
        book,
        EXPORT_WORDS.cover,
        `<section epub:type="cover" class="cover"><img src="images/cover.${cover.ext}" alt="${EXPORT_WORDS.cover}" style="max-width:100%;max-height:100%"/></section>`,
        'style.css'
      )
    )
    spine.push('<itemref idref="cover" linear="yes"/>')
  }

  if (hasTitle) {
    const mark = content.watermark
      ? `<p class="meta"><strong>${EXPORT_WORDS.draft}</strong></p>`
      : ''
    manifest.push('<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>')
    zip.addFile(
      'OEBPS/title.xhtml',
      page(book, book.title, mark + titlePageHtml(book), 'style.css')
    )
    spine.push('<itemref idref="title"/>')
  }

  zip.addFile('OEBPS/nav.xhtml', navXhtml(book, chunks, hasTitle))
  // Table des matières visible dans la lecture seulement si elle est demandée.
  if (content.toc && tocEntries(book).length > 0) spine.push('<itemref idref="nav"/>')

  chunks.forEach((chunk, i) => {
    const id = `c${String(i + 1).padStart(3, '0')}`
    manifest.push(`<item id="${id}" href="${chunk.file}" media-type="application/xhtml+xml"/>`)
    const mark =
      i === 0 && !hasTitle && content.watermark
        ? `<p class="meta"><strong>${EXPORT_WORDS.draft}</strong></p>`
        : ''
    zip.addFile(`OEBPS/${chunk.file}`, page(book, chunk.title, mark + chunk.html, '../style.css'))
    spine.push(`<itemref idref="${id}"/>`)
  })
  if (chunks.length === 0) {
    // Un EPUB doit avoir au moins un document dans sa lecture.
    manifest.push('<item id="c001" href="text/c001.xhtml" media-type="application/xhtml+xml"/>')
    zip.addFile('OEBPS/text/c001.xhtml', page(book, book.title, '<p></p>', '../style.css'))
    spine.push('<itemref idref="c001"/>')
  }

  zip.addFile('OEBPS/toc.ncx', ncx(book, uid, chunks, hasTitle))

  const modified = now.toISOString().replace(/\.\d+Z$/u, 'Z')
  const creator = book.author.trim()
    ? `<dc:creator id="creator">${escapeHtml(book.author.trim())}</dc:creator>`
    : ''
  const subject = book.genre.trim()
    ? `<dc:subject>${escapeHtml(book.genre.trim())}</dc:subject>`
    : ''
  zip.addFile(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${escapeHtml(book.language)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${uid}</dc:identifier>
<dc:title>${escapeHtml(book.title)}</dc:title>
<dc:language>${escapeHtml(book.language)}</dc:language>
${creator}
${subject}
<meta property="dcterms:modified">${modified}</meta>
${withCover ? '<meta name="cover" content="cover-image"/>' : ''}
</metadata>
<manifest>
${manifest.join('\n')}
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>
`
  )
}
