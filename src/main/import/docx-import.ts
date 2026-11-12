import { AppError } from '@shared/errors'
import { IMPORT_LIMITS } from '@shared/import'
import { decodeXml } from '../data/research-preview'
import { listZipEntries, readZipEntry } from '../data/zip-reader'
import { cleanRuns, isBreakText, type ImportBlock, type ParsedDocument, type Run } from './model'

/**
 * Lecture d'un document Word (.docx) : paragraphes, titres (styles « Titre 1 » à « Titre 9 » ou
 * niveau hiérarchique), gras / italique / souligné, listes, citations, sauts de ligne. Images,
 * notes de bas de page et tableaux sont comptés (avertissement) mais pas importés comme tels.
 * Lecture en mémoire, sans jamais écrire sur le disque ; taille décompressée bornée.
 */

const STYLES_MAX = 8 * 1024 * 1024

interface StyleInfo {
  name: string
  basedOn: string | null
  outline: number | null
}

/** Styles du document : nom, style parent, niveau hiérarchique. */
function readStyles(xml: string): Map<string, StyleInfo> {
  const styles = new Map<string, StyleInfo>()
  const re = /<w:style\s[^>]*?w:styleId="([^"]*)"[^>]*>([\s\S]*?)<\/w:style>/gu
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const body = m[2] ?? ''
    const name = /<w:name\s+w:val="([^"]*)"/u.exec(body)?.[1] ?? ''
    const basedOn = /<w:basedOn\s+w:val="([^"]*)"/u.exec(body)?.[1] ?? null
    const outline = /<w:outlineLvl\s+w:val="(\d)"/u.exec(body)?.[1]
    styles.set(m[1] ?? '', {
      name: decodeXml(name),
      basedOn,
      outline: outline === undefined ? null : Number(outline)
    })
  }
  return styles
}

function headingLevelOfName(name: string): number | null {
  const m = /^(?:heading|titre)\s*([1-9])$/iu.exec(name.trim())
  if (m) return Number(m[1])
  if (/^(?:title|titre)$/iu.test(name.trim())) return 0
  return null
}

/** Niveau de titre d'un style (en remontant ses styles parents), ou null. */
function styleLevel(styles: Map<string, StyleInfo>, id: string): number | null {
  let current: string | null = id
  for (let depth = 0; depth < 6 && current !== null; depth++) {
    const style: StyleInfo | undefined = styles.get(current)
    const byName = headingLevelOfName(style?.name ?? current)
    if (byName !== null) return byName
    if (style?.outline !== null && style?.outline !== undefined && style.outline <= 8) {
      return style.outline + 1
    }
    current = style?.basedOn ?? null
  }
  return null
}

function isQuoteStyle(styles: Map<string, StyleInfo>, id: string): boolean {
  const name = styles.get(id)?.name ?? id
  return /^(?:quote|intense quote|citation(?: intense)?|block text)$/iu.test(name.trim())
}

/** Listes : `numId` → vrai si numérotée (ordre), faux si à puces. */
function readNumbering(xml: string | null): Map<string, boolean> {
  const result = new Map<string, boolean>()
  if (!xml) return result
  const abstract = new Map<string, boolean>()
  const absRe = /<w:abstractNum\s[^>]*?w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/gu
  for (let m = absRe.exec(xml); m; m = absRe.exec(xml)) {
    const level0 = /<w:lvl\s[^>]*?w:ilvl="0"[^>]*>([\s\S]*?)<\/w:lvl>/u.exec(m[2] ?? '')?.[1] ?? ''
    const fmt = /<w:numFmt\s+w:val="([^"]*)"/u.exec(level0)?.[1] ?? 'bullet'
    abstract.set(m[1] ?? '', fmt !== 'bullet' && fmt !== 'none')
  }
  const numRe = /<w:num\s[^>]*?w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/gu
  for (let m = numRe.exec(xml); m; m = numRe.exec(xml)) {
    const abs = /<w:abstractNumId\s+w:val="(\d+)"/u.exec(m[2] ?? '')?.[1]
    if (abs !== undefined) result.set(m[1] ?? '', abstract.get(abs) ?? false)
  }
  return result
}

/** Une propriété à bascule (`<w:b/>`) est active sauf si sa valeur est « 0 », « false », « off » ou « none ». */
function toggle(rPr: string, tag: string): boolean {
  const m = new RegExp(`<w:${tag}(?:\\s+([^>]*?))?\\s*/?>`, 'u').exec(rPr)
  if (!m) return false
  const val = /w:val="([^"]*)"/u.exec(m[1] ?? '')?.[1]
  return val === undefined || !/^(?:0|false|off|none)$/iu.test(val)
}

function runsOf(paragraphXml: string, counters: { images: number; footnotes: number }): Run[] {
  const runs: Run[] = []
  const re = /<w:r(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/w:r>)/gu
  for (let m = re.exec(paragraphXml); m; m = re.exec(paragraphXml)) {
    const body = m[1] ?? ''
    if (body === '') continue
    const rPr = /<w:rPr>([\s\S]*?)<\/w:rPr>/u.exec(body)?.[1] ?? ''
    const rStyle = /<w:rStyle\s+w:val="([^"]*)"/u.exec(rPr)?.[1] ?? ''
    const bold = toggle(rPr, 'b') || /^(?:strong|fort)$/iu.test(rStyle)
    const italic = toggle(rPr, 'i') || /^(?:emphasis|accentuation)$/iu.test(rStyle)
    const underline = toggle(rPr, 'u')
    if (/<w:(?:drawing|pict)[\s/>]/u.test(body)) counters.images++
    if (/<w:(?:footnoteReference|endnoteReference)[\s/>]/u.test(body)) counters.footnotes++
    const pieces =
      /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\s*\/>|<w:noBreakHyphen\s*\/>/gu
    for (let p = pieces.exec(body); p; p = pieces.exec(body)) {
      if (p[1] !== undefined) {
        runs.push({ text: decodeXml(p[1]), bold, italic, underline })
      } else if (p[0].startsWith('<w:tab')) runs.push({ text: ' ' })
      else if (p[0].startsWith('<w:noBreakHyphen'))
        runs.push({ text: '-', bold, italic, underline })
      else if (!/w:type="page"|w:type="column"/u.test(p[0])) runs.push({ text: '', br: true })
    }
  }
  return runs
}

/** Document Word → blocs. Lève `import-unreadable` si l'archive n'est pas un .docx lisible. */
export function parseDocx(data: Buffer): ParsedDocument {
  const entries = listZipEntries(data)
  const find = (name: string): Buffer | null => {
    const entry = entries.find((e) => e.name === name)
    return entry ? readZipEntry(data, entry, IMPORT_LIMITS.docxXmlBytes) : null
  }
  const documentEntry = entries.find((e) => e.name === 'word/document.xml')
  if (!documentEntry) throw new AppError('import-unreadable')
  if (documentEntry.uncompressedSize > IMPORT_LIMITS.docxXmlBytes) {
    throw new AppError('import-too-large')
  }
  const documentXml = readZipEntry(data, documentEntry, IMPORT_LIMITS.docxXmlBytes)
  if (!documentXml) throw new AppError('import-unreadable')
  const source = documentXml.toString('utf8')

  const stylesEntry = entries.find((e) => e.name === 'word/styles.xml')
  const stylesXml = stylesEntry ? readZipEntry(data, stylesEntry, STYLES_MAX) : null
  const styles = stylesXml ? readStyles(stylesXml.toString('utf8')) : new Map<string, StyleInfo>()
  const numberingXml = find('word/numbering.xml')
  const numbering = readNumbering(numberingXml ? numberingXml.toString('utf8') : null)

  const counters = { images: 0, footnotes: 0 }
  const blocks: ImportBlock[] = []
  let total = 0
  const re = /<w:p(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/w:p>)/gu
  for (let m = re.exec(source); m; m = re.exec(source)) {
    const inner = m[1] ?? ''
    if (inner === '') continue
    if (++total > IMPORT_LIMITS.blocks) throw new AppError('import-too-large')
    const pPr = /<w:pPr>([\s\S]*?)<\/w:pPr>/u.exec(inner)?.[1] ?? ''
    const styleId = /<w:pStyle\s+w:val="([^"]*)"/u.exec(pPr)?.[1] ?? ''
    const runs = cleanRuns(runsOf(inner, counters))
    if (runs.length === 0) continue
    const text = runs.map((r) => (r.br ? '\n' : r.text)).join('')
    if (isBreakText(text)) {
      blocks.push({ t: 'break' })
      continue
    }
    // Niveau : style, sinon niveau hiérarchique écrit sur le paragraphe lui-même.
    let level = styleId === '' ? null : styleLevel(styles, styleId)
    const direct = /<w:outlineLvl\s+w:val="(\d)"/u.exec(pPr)?.[1]
    if (level === null && direct !== undefined && Number(direct) <= 8) level = Number(direct) + 1
    if (level === null && styleId !== '') {
      // Sans styles.xml : « Heading1 », « Titre2 », « Title ».
      level = headingLevelOfName(styleId.replace(/(\d)$/u, ' $1'))
    }
    if (level !== null) {
      blocks.push({ t: 'heading', level, runs })
      continue
    }
    const numId = /<w:numPr>[\s\S]*?<w:numId\s+w:val="(\d+)"/u.exec(pPr)?.[1]
    if (numId !== undefined && numId !== '0') {
      const ordered = numbering.get(numId) ?? false
      const last = blocks[blocks.length - 1]
      if (last?.t === 'list' && last.ordered === ordered) last.items.push(runs)
      else blocks.push({ t: 'list', ordered, items: [runs] })
      continue
    }
    if (styleId !== '' && isQuoteStyle(styles, styleId)) {
      const last = blocks[blocks.length - 1]
      if (last?.t === 'quote') last.paras.push(runs)
      else blocks.push({ t: 'quote', paras: [runs] })
      continue
    }
    blocks.push({ t: 'p', runs })
  }
  const tables = (source.match(/<w:tbl>/gu) ?? []).length
  return {
    blocks,
    warnings: { images: counters.images, footnotes: counters.footnotes, tables, encoding: null }
  }
}
