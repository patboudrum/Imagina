/**
 * Moteur de recherche et de remplacement (phase 8) : logique PURE, sans base de données ni
 * interface, utilisée par le processus principal et testée seule.
 *
 * Principes :
 * - On cherche paragraphe par paragraphe (un bloc de texte de l'éditeur), jamais à cheval sur deux.
 * - « Ignorer les accents » : le texte et la recherche sont dépouillés de leurs signes
 *   diacritiques avant comparaison, et chaque position trouvée est ramenée au texte d'origine.
 * - Un remplacement réécrit le JSON ProseMirror en conservant les marques (gras, italique,
 *   liens vers les fiches) du texte d'origine.
 */
import { AppError } from './errors'
import { MENTION_MARK } from './prosemirror-text'
import type { SearchOptions } from './search'

// ───────────────────────── Texte sans accents ─────────────────────────

const LIGATURES: Readonly<Record<string, string>> = { œ: 'oe', Œ: 'OE', æ: 'ae', Æ: 'AE' }

export interface Folded {
  text: string
  /** `origin[i]` = position, dans le texte d'origine, du caractère `i` du texte plié. Null = identique. */
  origin: Int32Array | null
}

/** Texte sans signes diacritiques (et, si demandé, sans ligatures), avec le recalage des positions. */
export function fold(original: string, ligatures: boolean): Folded {
  let plain = true
  for (let i = 0; i < original.length; i++) {
    if (original.charCodeAt(i) >= 0xc0) {
      plain = false
      break
    }
  }
  if (plain) return { text: original, origin: null }

  let text = ''
  const origin: number[] = []
  let index = 0
  for (const ch of original) {
    let out: string
    if (ch.charCodeAt(0) < 0xc0) out = ch
    else {
      const ligature = ligatures ? LIGATURES[ch] : undefined
      out = ligature ?? ch.normalize('NFD').replace(/\p{M}/gu, '')
    }
    text += out
    for (let k = 0; k < out.length; k++) origin.push(index)
    index += ch.length
  }
  return { text, origin: Int32Array.from(origin) }
}

function toOriginalStart(f: Folded, i: number): number {
  return f.origin ? (f.origin[i] ?? 0) : i
}

function toOriginalEnd(f: Folded, original: string, end: number): number {
  if (!f.origin) return end
  if (end >= f.text.length) return original.length
  const last = f.origin[end - 1]
  let j = end
  while (j < f.text.length && f.origin[j] === last) j++
  return j >= f.text.length ? original.length : (f.origin[j] ?? original.length)
}

// ───────────────────────── Recherche ─────────────────────────

/** Occurrence trouvée, en positions du texte d'ORIGINE. */
export interface Span {
  start: number
  end: number
  /** Texte d'origine de la correspondance (0) et des groupes capturants (1…). */
  groups: (string | undefined)[]
  named?: Record<string, string>
}

export interface Matcher {
  findAll(text: string, max: number): Span[]
}

const SYNTAX = /[\\^$.*+?()[\]{}|]/u

/** Expression qui reconnaît le texte tel quel : espaces souples, apostrophes droite ou courbe. */
function literalSource(term: string): string {
  let out = ''
  let inSpace = false
  for (const ch of term) {
    if (/\s/u.test(ch)) {
      if (!inSpace) out += '\\s+'
      inSpace = true
      continue
    }
    inSpace = false
    if (ch === "'" || ch === '’') out += "['’]"
    else out += SYNTAX.test(ch) ? `\\${ch}` : ch
  }
  return out
}

const WORD = '[\\p{L}\\p{N}_]'

/** Compile la recherche. `captureGroups` : garder le texte des groupes (pour `$1` au remplacement). */
export function compileMatcher(
  text: string,
  options: SearchOptions,
  captureGroups = false
): Matcher {
  if (text.length === 0) throw new AppError('invalid-input')
  const foldAccents = !options.matchAccents
  const ligatures = foldAccents && !options.regex
  const term = foldAccents ? fold(text, ligatures).text : text
  const core = options.regex ? term : literalSource(term)
  const source = options.wholeWord ? `(?<!${WORD})(?:${core})(?!${WORD})` : core
  const wantIndices = captureGroups && options.regex
  const flags = `gu${options.caseSensitive ? '' : 'i'}${options.regex ? 'm' : ''}${wantIndices ? 'd' : ''}`

  let re: RegExp
  try {
    re = new RegExp(source, flags)
  } catch {
    throw new AppError('search-invalid-pattern')
  }

  return {
    findAll(original, max) {
      const f = foldAccents ? fold(original, ligatures) : { text: original, origin: null }
      const spans: Span[] = []
      re.lastIndex = 0
      for (let m = re.exec(f.text); m !== null && spans.length < max; m = re.exec(f.text)) {
        if (m[0].length === 0) {
          // Correspondance vide (ex. « ^ ») : sans intérêt, on avance d'un caractère entier.
          const code = f.text.codePointAt(re.lastIndex) ?? 0
          re.lastIndex += code > 0xffff ? 2 : 1
          continue
        }
        const start = toOriginalStart(f, m.index)
        const end = toOriginalEnd(f, original, m.index + m[0].length)
        const span: Span = { start, end, groups: [original.slice(start, end)] }
        if (wantIndices && m.indices) {
          for (let g = 1; g < m.indices.length; g++) {
            const range = m.indices[g]
            span.groups.push(
              range
                ? original.slice(toOriginalStart(f, range[0]), toOriginalEnd(f, original, range[1]))
                : undefined
            )
          }
          const named = m.indices.groups
          if (named) {
            span.named = {}
            for (const [name, range] of Object.entries(named)) {
              if (range) {
                span.named[name] = original.slice(
                  toOriginalStart(f, range[0]),
                  toOriginalEnd(f, original, range[1])
                )
              }
            }
          }
        }
        spans.push(span)
      }
      return spans
    }
  }
}

/** Vrai si le modèle de remplacement utilise des groupes (`$1`, `$<nom>`). */
export function usesGroups(template: string): boolean {
  return /\$(?:\d|<)/u.test(template)
}

/**
 * Texte qui remplace une occurrence. En mode expression régulière : `$&` (tout), `$1`…`$99`,
 * `$<nom>` et `$$` ; sinon le texte est inséré tel quel.
 */
export function expandReplacement(template: string, span: Span, regex: boolean): string {
  if (!regex) return template
  return template.replace(/\$(\$|&|\d{1,2}|<[^>]*>)/gu, (whole, token: string) => {
    if (token === '$') return '$'
    if (token === '&') return span.groups[0] ?? ''
    if (token.startsWith('<')) return span.named?.[token.slice(1, -1)] ?? ''
    const two = Number(token)
    if (two >= 1 && two < span.groups.length) return span.groups[two] ?? ''
    const one = Number(token[0])
    if (token.length === 2 && one >= 1 && one < span.groups.length) {
      return (span.groups[one] ?? '') + token[1]
    }
    return whole
  })
}

/** Extrait d'une occurrence avec son contexte, sur une seule ligne. */
export function makeContext(
  text: string,
  start: number,
  end: number,
  chars: number
): { before: string; match: string; after: string } {
  const flat = (s: string): string => s.replace(/\s+/gu, ' ')
  const from = Math.max(0, start - chars)
  const to = Math.min(text.length, end + chars)
  const matchEnd = Math.min(end, start + chars * 4)
  return {
    before: (from > 0 ? '…' : '') + flat(text.slice(from, start)),
    match: flat(text.slice(start, matchEnd)) + (matchEnd < end ? '…' : ''),
    after: flat(text.slice(end, to)) + (to < text.length ? '…' : '')
  }
}

// ───────────────────────── Documents ProseMirror (JSON) ─────────────────────────

interface Mark {
  type?: unknown
  attrs?: unknown
}

interface PmNode {
  type?: unknown
  text?: unknown
  content?: PmNode[]
  marks?: Mark[]
}

/** Types qui contiennent directement du texte (correspond à `isTextblock` de l'éditeur). */
const TEXTBLOCK_TYPES = new Set(['paragraph', 'heading', 'codeBlock'])

/** Un paragraphe du document : son nœud (modifiable) et son texte (sauts de ligne = `\n`). */
export interface BlockRef {
  node: PmNode
  text: string
}

function isInline(child: PmNode): boolean {
  return child.type === 'text' || child.type === 'hardBreak'
}

function isTextblock(node: PmNode): boolean {
  if (typeof node.type === 'string' && TEXTBLOCK_TYPES.has(node.type)) return true
  return Array.isArray(node.content) && node.content.length > 0 && node.content.every(isInline)
}

function blockText(node: PmNode): string {
  let out = ''
  for (const child of node.content ?? []) {
    if (child.type === 'hardBreak') out += '\n'
    else if (typeof child.text === 'string') out += child.text
  }
  return out
}

function collectBlocks(node: PmNode, out: BlockRef[]): void {
  if (typeof node !== 'object' || node === null) return
  if (isTextblock(node)) {
    out.push({ node, text: blockText(node) })
    return
  }
  if (Array.isArray(node.content)) for (const child of node.content) collectBlocks(child, out)
}

/**
 * Paragraphes d'un document, dans l'ordre. La numérotation est la même que celle de
 * l'éditeur (les nœuds « texte » de ProseMirror), ce qui permet d'y retrouver une occurrence.
 */
export function docBlocks(doc: unknown): BlockRef[] {
  const out: BlockRef[] = []
  collectBlocks(doc as PmNode, out)
  return out
}

export function parseDoc(docJson: string): PmNode | null {
  try {
    const doc = JSON.parse(docJson) as PmNode | null
    return typeof doc === 'object' && doc !== null && doc.type === 'doc' ? doc : null
  } catch {
    return null
  }
}

// ───────────────────────── Remplacement ─────────────────────────

/** Une occurrence à remplacer, dans un paragraphe. */
export interface Edit {
  start: number
  end: number
  text: string
}

interface Segment {
  start: number
  end: number
  node: PmNode
}

function sameMarks(a: PmNode, b: PmNode): boolean {
  return JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? [])
}

function textNode(text: string, marks: Mark[] | undefined): PmNode {
  const node: PmNode = { type: 'text', text }
  if (marks && marks.length > 0) node.marks = marks
  return node
}

/** Nœuds (texte et sauts de ligne) qui représentent un texte de remplacement. */
function replacementNodes(text: string, marks: Mark[] | undefined): PmNode[] {
  const nodes: PmNode[] = []
  text.split('\n').forEach((line, i) => {
    if (i > 0) nodes.push({ type: 'hardBreak' })
    if (line.length > 0) nodes.push(textNode(line, marks))
  })
  return nodes
}

/**
 * Réécrit le contenu d'un paragraphe. Le texte de remplacement reprend les marques du début de
 * l'occurrence ; un lien vers une fiche n'est conservé que si toute l'occurrence se trouve à
 * l'intérieur de ce lien (sinon il s'étendrait à du texte qui n'en faisait pas partie).
 */
function rewriteBlock(content: PmNode[], edits: readonly Edit[]): PmNode[] {
  const segments: Segment[] = []
  let offset = 0
  for (const node of content) {
    const length =
      node.type === 'hardBreak' ? 1 : typeof node.text === 'string' ? node.text.length : 0
    segments.push({ start: offset, end: offset + length, node })
    offset += length
  }

  const out: PmNode[] = []
  let ei = 0
  const emitted = new Set<number>()
  for (const seg of segments) {
    const isBreak = seg.node.type === 'hardBreak'
    const text = typeof seg.node.text === 'string' ? seg.node.text : ''
    let cursor = seg.start
    while (cursor < seg.end) {
      const edit = edits[ei]
      if (!edit || edit.start >= seg.end) {
        out.push(isBreak ? seg.node : textNode(text.slice(cursor - seg.start), seg.node.marks))
        cursor = seg.end
      } else if (edit.start > cursor) {
        out.push(textNode(text.slice(cursor - seg.start, edit.start - seg.start), seg.node.marks))
        cursor = edit.start
      } else {
        if (!emitted.has(ei)) {
          emitted.add(ei)
          let marks = isBreak ? undefined : seg.node.marks
          if (marks && edit.end > seg.end) {
            marks = marks.filter((m) => m.type !== MENTION_MARK)
          }
          out.push(...replacementNodes(edit.text, marks))
        }
        cursor = Math.min(seg.end, edit.end)
        if (edit.end <= seg.end) ei++
      }
    }
    // Une occurrence qui commence exactement à la fin du texte : traitée au segment suivant.
  }
  // Occurrence vide à la toute fin : jamais produite (les correspondances vides sont ignorées).

  const merged: PmNode[] = []
  for (const node of out) {
    const previous = merged[merged.length - 1]
    if (previous && previous.type === 'text' && node.type === 'text' && sameMarks(previous, node)) {
      previous.text = `${previous.text as string}${node.text as string}`
    } else {
      merged.push(node)
    }
  }
  return merged
}

export interface DocReplacement {
  /** Nouveau document (JSON) ; identique à l'ancien si rien n'a été remplacé. */
  json: string
  count: number
}

/**
 * Remplace dans un document. `accept(bloc, début)` permet d'écarter des occurrences.
 * Les occurrences sont retrouvées par le même moteur que la recherche : mêmes positions.
 */
export function replaceInDoc(
  docJson: string,
  matcher: Matcher,
  template: string,
  regex: boolean,
  accept: (block: number, start: number) => boolean,
  maxPerBlock: number
): DocReplacement {
  const doc = parseDoc(docJson)
  if (!doc) return { json: docJson, count: 0 }
  let count = 0
  docBlocks(doc).forEach((block, index) => {
    const edits: Edit[] = []
    for (const span of matcher.findAll(block.text, maxPerBlock)) {
      if (!accept(index, span.start)) continue
      edits.push({
        start: span.start,
        end: span.end,
        text: expandReplacement(template, span, regex)
      })
    }
    if (edits.length === 0 || !Array.isArray(block.node.content)) return
    block.node.content = rewriteBlock(block.node.content, edits)
    count += edits.length
  })
  return count === 0 ? { json: docJson, count: 0 } : { json: JSON.stringify(doc), count }
}

/** Remplace dans un texte simple (titre, synopsis, notes). */
export function replaceInText(
  text: string,
  matcher: Matcher,
  template: string,
  regex: boolean,
  accept: (start: number) => boolean,
  maxHits: number
): { text: string; count: number } {
  let out = ''
  let cursor = 0
  let count = 0
  for (const span of matcher.findAll(text, maxHits)) {
    if (!accept(span.start)) continue
    out += text.slice(cursor, span.start) + expandReplacement(template, span, regex)
    cursor = span.end
    count++
  }
  return count === 0 ? { text, count: 0 } : { text: out + text.slice(cursor), count }
}
