import { cleanRuns, isBreakText, type ImportBlock, type ParsedDocument, type Run } from './model'

/**
 * Lecture d'un fichier Markdown : titres (`#` et soulignés), paragraphes, citations, listes,
 * séparateurs, gras, italique, souligné (`<u>`). Le HTML est ignoré (jamais interprété) ; les images
 * sont comptées mais pas importées ; les liens ne gardent que leur texte.
 */

const BR = '\u2028'
const ENTITIES: Record<string, string> = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"' }

const INLINE =
  /\\(?<esc>[\\`*_{}[\]()#+\-.!<>|~"'])|`(?<code>[^`]+)`|(?<tri>\*\*\*|___)(?=\S)(?<trib>[\s\S]*?\S)\k<tri>|\*\*(?=\S)(?<bs>[\s\S]*?\S)\*\*|__(?=\S)(?<bu>[\s\S]*?\S)__|\*(?=\S)(?<is>[^*]*?\S)\*|(?<![\p{L}\p{N}])_(?=\S)(?<iu>[^_]*?\S)_(?![\p{L}\p{N}])|(?<img>!)?\[(?<label>[^\]]*)\]\((?<href>[^)]*)\)|<u>(?<und>[\s\S]*?)<\/u>|<br\s*\/?>|&(?<ent>nbsp|amp|lt|gt|quot);|~~(?<del>[\s\S]*?)~~|<\/?[a-zA-Z][^>]*>|\u2028/gu

type Marks = Pick<Run, 'bold' | 'italic' | 'underline'>

function inlineRuns(source: string, marks: Marks, ctx: { images: number }, depth = 0): Run[] {
  const out: Run[] = []
  const push = (text: string, extra: Marks = {}): void => {
    if (text !== '') out.push({ text, ...marks, ...extra })
  }
  let last = 0
  const re = new RegExp(INLINE.source, INLINE.flags)
  for (let m = re.exec(source); m; m = re.exec(source)) {
    push(source.slice(last, m.index))
    last = m.index + m[0].length
    const g = m.groups ?? {}
    const nest = (inner: string, extra: Marks): Run[] =>
      depth < 6
        ? inlineRuns(inner, { ...marks, ...extra }, ctx, depth + 1)
        : [{ text: inner, ...marks, ...extra }]
    if (g['esc'] !== undefined) push(g['esc'])
    else if (g['code'] !== undefined) push(g['code'])
    else if (g['trib'] !== undefined) out.push(...nest(g['trib'], { bold: true, italic: true }))
    else if (g['bs'] !== undefined || g['bu'] !== undefined) {
      out.push(...nest((g['bs'] ?? g['bu']) as string, { bold: true }))
    } else if (g['is'] !== undefined || g['iu'] !== undefined) {
      out.push(...nest((g['is'] ?? g['iu']) as string, { italic: true }))
    } else if (g['label'] !== undefined) {
      if (g['img'] !== undefined) {
        ctx.images++
        push(g['label'])
      } else out.push(...nest(g['label'], {}))
    } else if (g['und'] !== undefined) out.push(...nest(g['und'], { underline: true }))
    else if (g['ent'] !== undefined) push(ENTITIES[g['ent']] ?? '')
    else if (g['del'] !== undefined) out.push(...nest(g['del'], {}))
    else if (m[0] === BR || m[0].toLowerCase().startsWith('<br')) out.push({ text: '', br: true })
    // Autres balises HTML : ignorées.
  }
  push(source.slice(last))
  return out
}

const ATX = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/u
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/u
const FENCE = /^ {0,3}(```|~~~)/u
const BULLET = /^( *)([-*+])[ \t]+(.*)$/u
const ORDERED = /^( *)(\d{1,9})[.)][ \t]+(.*)$/u
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/u

function startsBlock(line: string): boolean {
  return (
    line.trim() === '' ||
    FENCE.test(line) ||
    ATX.test(line) ||
    RULE.test(line) ||
    line.trimStart().startsWith('>') ||
    BULLET.test(line) ||
    ORDERED.test(line)
  )
}

function hardBreakEnd(line: string): boolean {
  return / {2,}$/u.test(line) || /\\$/u.test(line)
}

function parseBlocks(
  lines: readonly string[],
  ctx: { images: number },
  depth: number
): ImportBlock[] {
  const blocks: ImportBlock[] = []
  const runs = (text: string): Run[] => cleanRuns(inlineRuns(text, {}, ctx))
  let i = 0
  while (i < lines.length) {
    const line = lines[i] as string
    if (line.trim() === '') {
      i++
      continue
    }
    if (FENCE.test(line)) {
      i++
      while (i < lines.length && !FENCE.test(lines[i] as string)) {
        const code = cleanRuns([{ text: lines[i] as string }])
        if (code.length > 0) blocks.push({ t: 'p', runs: code })
        i++
      }
      i++
      continue
    }
    const atx = ATX.exec(line)
    if (atx) {
      const r = runs(atx[2] ?? '')
      if (r.length > 0) blocks.push({ t: 'heading', level: (atx[1] as string).length, runs: r })
      i++
      continue
    }
    // Règle horizontale, ou « # » seul : séparateur de scène.
    if (/^ {0,3}#{1,6}[ \t]*$/u.test(line) || RULE.test(line)) {
      blocks.push({ t: 'break' })
      i++
      continue
    }
    if (line.trimStart().startsWith('>') && depth < 3) {
      const inner: string[] = []
      while (i < lines.length && (lines[i] as string).trimStart().startsWith('>')) {
        inner.push((lines[i] as string).trimStart().replace(/^>[ \t]?/u, ''))
        i++
      }
      const paras: Run[][] = []
      for (const b of parseBlocks(inner, ctx, depth + 1)) {
        if (b.t === 'p' || b.t === 'heading') paras.push(b.runs)
        else if (b.t === 'quote') paras.push(...b.paras)
        else if (b.t === 'list') paras.push(...b.items)
      }
      if (paras.length > 0) blocks.push({ t: 'quote', paras })
      continue
    }
    if (BULLET.test(line) || ORDERED.test(line)) {
      const ordered = ORDERED.test(line) && !BULLET.test(line)
      // Une liste ne continue qu'avec le même genre de puces ; l'autre genre ouvre une autre liste.
      const sameKind = (l: string): RegExpExecArray | null =>
        ordered ? ORDERED.exec(l) : BULLET.exec(l)
      const items: string[] = []
      while (i < lines.length) {
        const current = lines[i] as string
        const m = sameKind(current)
        if (m) {
          items.push(m[3] ?? '')
          i++
        } else if (current.trim() !== '' && /^ {2,}\S/u.test(current) && items.length > 0) {
          items[items.length - 1] += ` ${current.trim()}`
          i++
        } else if (
          current.trim() === '' &&
          i + 1 < lines.length &&
          sameKind(lines[i + 1] as string)
        ) {
          i++
        } else break
      }
      const cleaned = items.map(runs).filter((r) => r.length > 0)
      if (cleaned.length > 0) blocks.push({ t: 'list', ordered, items: cleaned })
      continue
    }

    // Paragraphe (ou titre souligné) : la ligne courante, puis les suivantes jusqu'à un autre bloc.
    const para: string[] = [line]
    i++
    let setext: number | null = null
    while (i < lines.length) {
      const current = lines[i] as string
      const underline = SETEXT.exec(current)
      if (underline) {
        setext = (underline[1] as string).startsWith('=') ? 1 : 2
        i++
        break
      }
      if (startsBlock(current)) break
      para.push(current)
      i++
    }
    let text = ''
    para.forEach((l, index) => {
      const last = index === para.length - 1
      const body = l.replace(/\\$/u, '').trim()
      text += last ? body : body + (hardBreakEnd(l) ? BR : ' ')
    })
    const r = runs(text)
    if (r.length === 0) continue
    if (setext !== null) blocks.push({ t: 'heading', level: setext, runs: r })
    else blocks.push({ t: 'p', runs: r })
  }
  return blocks
}

/** Retire un en-tête YAML (`---` … `---`) en tête de fichier. */
function stripFrontMatter(lines: string[]): string[] {
  if (lines[0]?.trim() !== '---') return lines
  for (let i = 1; i < Math.min(lines.length, 80); i++) {
    const l = (lines[i] as string).trim()
    if (l === '---' || l === '...') return lines.slice(i + 1)
  }
  return lines
}

export function parseMarkdown(raw: string): ParsedDocument {
  const ctx = { images: 0 }
  const lines = stripFrontMatter(raw.replace(/\r\n?/gu, '\n').split('\n'))
  const blocks = parseBlocks(
    lines.map((l) => l.replace(/<!--[\s\S]*?-->/gu, '')),
    ctx,
    0
  )
  // Un paragraphe réduit à « * * * » n'a pas pu passer par la règle : il reste un séparateur.
  const fixed = blocks.map((b): ImportBlock => {
    if (b.t === 'p') {
      const text = b.runs.map((r) => r.text).join('')
      if (isBreakText(text)) return { t: 'break' }
    }
    return b
  })
  return {
    blocks: fixed,
    warnings: { images: ctx.images, footnotes: 0, tables: 0, encoding: null }
  }
}
