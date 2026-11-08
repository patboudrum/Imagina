/**
 * Markdown minimal pour l'aperçu des fichiers .md : titres, paragraphes, listes, citations,
 * blocs de code, séparateurs ; gras, italique, code, liens. Produit un arbre de données
 * (jamais du HTML) : l'interface le transforme en éléments React, donc rien n'est interprété.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] }

export type Block =
  | { t: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; c: Inline[] }
  | { t: 'paragraph'; c: Inline[] }
  | { t: 'quote'; c: Block[] }
  | { t: 'list'; ordered: boolean; items: Inline[][] }
  | { t: 'code'; v: string }
  | { t: 'rule' }

const MAX_DEPTH = 3
const INLINE_RE =
  /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<![\p{L}\p{N}])__([^_\n]+)__(?![\p{L}\p{N}])|\*([^*\s][^*\n]*)\*|(?<![\p{L}\p{N}])_([^_\s][^_\n]*)_(?![\p{L}\p{N}])|!?\[([^\]\n]*)\]\(([^)\s]+)\)/gu

function safeHref(href: string): string | null {
  return /^https?:\/\//iu.test(href) ? href : null
}

export function parseInline(source: string, depth = 0): Inline[] {
  const out: Inline[] = []
  let last = 0
  const re = new RegExp(INLINE_RE.source, INLINE_RE.flags)
  const push = (v: string): void => {
    if (v !== '') out.push({ t: 'text', v })
  }
  for (let m = re.exec(source); m; m = re.exec(source)) {
    push(source.slice(last, m.index))
    last = m.index + m[0].length
    const canNest = depth < MAX_DEPTH
    if (m[1] !== undefined) out.push({ t: 'code', v: m[1] })
    else if (m[2] !== undefined || m[3] !== undefined) {
      const inner = (m[2] ?? m[3]) as string
      out.push({
        t: 'strong',
        c: canNest ? parseInline(inner, depth + 1) : [{ t: 'text', v: inner }]
      })
    } else if (m[4] !== undefined || m[5] !== undefined) {
      const inner = (m[4] ?? m[5]) as string
      out.push({ t: 'em', c: canNest ? parseInline(inner, depth + 1) : [{ t: 'text', v: inner }] })
    } else {
      const label = m[6] ?? ''
      const href = safeHref(m[7] ?? '')
      if (m[0].startsWith('!'))
        push(label) // images : seulement leur texte alternatif
      else if (href) out.push({ t: 'link', href, c: parseInline(label, depth + 1) })
      else push(label !== '' ? label : (m[7] ?? ''))
    }
  }
  push(source.slice(last))
  return out
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/u
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/u
const BULLET = /^\s{0,3}[-*+]\s+(.*)$/u
const ORDERED = /^\s{0,3}\d{1,9}[.)]\s+(.*)$/u
const FENCE = /^\s{0,3}```/u

export function parseMarkdown(source: string, depth = 0): Block[] {
  const lines = source.replace(/\r\n?/gu, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (line.trim() === '') {
      i++
      continue
    }
    if (FENCE.test(line)) {
      const code: string[] = []
      i++
      while (i < lines.length && !FENCE.test(lines[i] ?? '')) code.push(lines[i++] ?? '')
      i++ // fermeture (ou fin du texte)
      blocks.push({ t: 'code', v: code.join('\n') })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({
        t: 'heading',
        level: (heading[1] as string).length as 1 | 2 | 3 | 4 | 5 | 6,
        c: parseInline(heading[2] ?? '')
      })
      i++
      continue
    }
    if (RULE.test(line)) {
      blocks.push({ t: 'rule' })
      i++
      continue
    }
    if (line.trimStart().startsWith('>') && depth < MAX_DEPTH) {
      const inner: string[] = []
      while (i < lines.length && (lines[i] ?? '').trimStart().startsWith('>')) {
        inner.push((lines[i] ?? '').trimStart().replace(/^>\s?/u, ''))
        i++
      }
      blocks.push({ t: 'quote', c: parseMarkdown(inner.join('\n'), depth + 1) })
      continue
    }
    const bullet = BULLET.exec(line)
    const ordered = ORDERED.exec(line)
    if (bullet || ordered) {
      const re = bullet ? BULLET : ORDERED
      const items: Inline[][] = []
      while (i < lines.length) {
        const m = re.exec(lines[i] ?? '')
        if (!m) break
        items.push(parseInline(m[1] ?? ''))
        i++
      }
      blocks.push({ t: 'list', ordered: !bullet, items })
      continue
    }
    // Paragraphe : la ligne courante, puis les suivantes jusqu'à une ligne vide ou un autre bloc.
    // La première est toujours consommée : c'est ce qui garantit que l'analyse avance (une
    // citation trop profondément imbriquée est du texte, pas un bloc à part).
    const paragraph: string[] = [line.trim()]
    i++
    while (i < lines.length) {
      const current = lines[i] ?? ''
      if (
        current.trim() === '' ||
        FENCE.test(current) ||
        HEADING.test(current) ||
        RULE.test(current) ||
        BULLET.test(current) ||
        ORDERED.test(current) ||
        (depth < MAX_DEPTH && current.trimStart().startsWith('>'))
      ) {
        break
      }
      paragraph.push(current.trim())
      i++
    }
    blocks.push({ t: 'paragraph', c: parseInline(paragraph.join(' ')) })
  }
  return blocks
}
