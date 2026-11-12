import { closeSync, openSync, readSync } from 'node:fs'
import { isMarkdownName, RESEARCH_LIMITS, type PreviewParagraph } from '@shared/research'
import { listZipEntries, readZipEntry } from './zip-reader'

/** Aperçus textuels : fichiers texte / Markdown et documents Word (DOCX). Lecture seule, bornée. */

const MAX_DOCX_XML_BYTES = 30 * 1024 * 1024

/** Début d'un fichier texte : au plus `previewChars` caractères. */
export function readTextPreview(
  fullPath: string,
  name: string,
  maxChars: number = RESEARCH_LIMITS.previewChars
): { text: string; truncated: boolean; markdown: boolean } {
  const wanted = maxChars * 4 + 4
  const fd = openSync(fullPath, 'r')
  let buffer: Buffer
  let bytesRead: number
  try {
    buffer = Buffer.alloc(wanted)
    bytesRead = readSync(fd, buffer, 0, wanted, 0)
  } finally {
    closeSync(fd)
  }
  let text = buffer.toString('utf8', 0, bytesRead)
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  let truncated = bytesRead === wanted
  const chars = Array.from(text)
  if (chars.length > maxChars) {
    text = chars.slice(0, maxChars).join('')
    truncated = true
  } else if (truncated) {
    text = text.replace(/�+$/u, '')
  }
  return { text, truncated, markdown: isMarkdownName(name) }
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
}

export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const point = Number.parseInt(code.slice(2), 16)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : ''
    }
    if (code.startsWith('#')) {
      const point = Number.parseInt(code.slice(1), 10)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : ''
    }
    return ENTITIES[code.toLowerCase()] ?? whole
  })
}

function styleOf(paragraphXml: string): PreviewParagraph['style'] {
  if (/<w:numPr[\s>/]/u.test(paragraphXml)) return 'li'
  const style = /<w:pStyle\s+w:val="([^"]*)"/u.exec(paragraphXml)?.[1] ?? ''
  const heading = /^(?:heading|titre)\s*([1-9])$/iu.exec(style)
  if (heading) {
    const level = Number(heading[1])
    return level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3'
  }
  if (/^title$/iu.test(style)) return 'h1'
  return 'p'
}

function paragraphText(paragraphXml: string): string {
  let text = ''
  const pieces = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>|<w:cr\s*\/>/gu
  for (let m = pieces.exec(paragraphXml); m; m = pieces.exec(paragraphXml)) {
    if (m[1] !== undefined) text += decodeXml(m[1])
    else if (m[0].startsWith('<w:tab')) text += '\t'
    else text += '\n'
  }
  return text
}

/** Paragraphes d'un document DOCX (texte seul, titres et listes repérés). */
export function readDocxPreview(
  data: Buffer,
  maxChars: number = RESEARCH_LIMITS.previewChars
): {
  paragraphs: PreviewParagraph[]
  truncated: boolean
} {
  const entry = listZipEntries(data).find((e) => e.name === 'word/document.xml')
  const xml = entry ? readZipEntry(data, entry, MAX_DOCX_XML_BYTES) : null
  if (!xml) return { paragraphs: [], truncated: false }
  const source = xml.toString('utf8')
  const paragraphs: PreviewParagraph[] = []
  let total = 0
  let truncated = false
  const re = /<w:p(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/w:p>)/gu
  for (let m = re.exec(source); m; m = re.exec(source)) {
    const inner = m[1] ?? ''
    const text = paragraphText(inner)
    if (text === '' && paragraphs.at(-1)?.text === '') continue // pas de lignes vides en série
    if (total + text.length > maxChars) {
      truncated = true
      break
    }
    total += text.length
    paragraphs.push({ style: styleOf(inner), text })
  }
  while (paragraphs.at(-1)?.text === '') paragraphs.pop()
  return { paragraphs, truncated }
}
