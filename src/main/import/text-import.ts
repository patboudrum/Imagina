import { isBreakText, cleanRuns, type ImportBlock, type ParsedDocument } from './model'

/** Lecture d'un fichier texte (.txt) : encodage, paragraphes, séparateurs de scène. */

export interface DecodedText {
  text: string
  /** Encodage utilisé quand le fichier n'était pas de l'UTF-8 ; null sinon. */
  encoding: string | null
}

/** Texte d'un fichier : UTF-8 (avec ou sans BOM), UTF-16 (BOM), sinon Windows-1252. */
export function decodeText(buffer: Buffer): DecodedText {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(buffer.subarray(2)), encoding: 'UTF-16' }
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(buffer.subarray(2)), encoding: 'UTF-16' }
  }
  const body =
    buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf
      ? buffer.subarray(3)
      : buffer
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(body), encoding: null }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(body), encoding: 'Windows-1252' }
  }
}

/** Vrai si le contenu ressemble à du binaire (octets nuls) : jamais importé comme du texte. */
export function looksBinary(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 8192)
  if (
    head.length >= 2 &&
    ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff))
  ) {
    return false // UTF-16 contient des octets nuls
  }
  return head.includes(0)
}

const TERMINATOR = /[.!?…»”"]$/u

/**
 * Texte « à retour à la ligne forcé » (lignes de 60 à 80 signes coupées au milieu des phrases) ?
 * Dans ce cas les lignes d'un même bloc sont rejointes ; sinon une ligne = un paragraphe.
 */
function isHardWrapped(groups: readonly string[][]): boolean {
  const multi = groups.filter((g) => g.length > 1)
  if (multi.length === 0 || multi.length / groups.length < 0.6) return false
  const inner = multi.flatMap((g) => g.slice(0, -1))
  const wrapped = inner.filter((l) => l.length >= 45 && l.length <= 95 && !TERMINATOR.test(l))
  return inner.length >= 4 && wrapped.length / inner.length >= 0.7
}

export function parseText(raw: string): ParsedDocument {
  const lines = raw
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .map((l) => l.trim())
  const groups: string[][] = []
  let current: string[] = []
  for (const line of lines) {
    if (line === '') {
      if (current.length > 0) groups.push(current)
      current = []
    } else current.push(line)
  }
  if (current.length > 0) groups.push(current)

  const hardWrapped = isHardWrapped(groups)
  const paragraphs = hardWrapped ? groups.map((g) => [g.join(' ')]) : groups.flat().map((l) => [l])

  const blocks: ImportBlock[] = []
  for (const [text] of paragraphs) {
    if (text === undefined) continue
    if (isBreakText(text)) {
      blocks.push({ t: 'break' })
      continue
    }
    const runs = cleanRuns([{ text }])
    if (runs.length > 0) blocks.push({ t: 'p', runs })
  }
  return { blocks, warnings: { images: 0, footnotes: 0, tables: 0, encoding: null } }
}
