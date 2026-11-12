import { countWords } from '@shared/prosemirror-text'
import type { ImportWarnings } from '@shared/import'
import { frenchizeSegments } from '../export/typography'

/**
 * Modèle intermédiaire de l'import : chaque format (TXT, Markdown, DOCX) est lu en une suite de
 * blocs, puis un seul code construit le plan (parties, chapitres, scènes) et les documents de
 * l'éditeur. Le découpage se décide donc une seule fois, quel que soit le format.
 */

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** Saut de ligne dans le paragraphe (le texte est alors vide). */
  br?: boolean
}

export type ImportBlock =
  /** `level` : 0 = style « Titre » de Word, 1 à 9 = titres, 101 / 102 = titres repérés dans le texte. */
  | { t: 'heading'; level: number; runs: Run[] }
  | { t: 'p'; runs: Run[] }
  | { t: 'quote'; paras: Run[][] }
  | { t: 'list'; ordered: boolean; items: Run[][] }
  | { t: 'break' }

export interface ParsedDocument {
  blocks: ImportBlock[]
  warnings: ImportWarnings
}

export const NO_WARNINGS: ImportWarnings = { images: 0, footnotes: 0, tables: 0, encoding: null }

export function runsText(runs: readonly Run[]): string {
  return runs.map((r) => (r.br ? '\n' : r.text)).join('')
}

// ───────────────────────── Nettoyage ─────────────────────────

/* eslint-disable no-control-regex */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\ufeff\u00ad]/gu
/* eslint-enable no-control-regex */

const sameFormat = (a: Run, b: Run): boolean =>
  !a.br &&
  !b.br &&
  !!a.bold === !!b.bold &&
  !!a.italic === !!b.italic &&
  !!a.underline === !!b.underline

/**
 * Texte propre : NFC, caractères de contrôle retirés, tabulations et espaces multiples ramenés à
 * une espace, bords du paragraphe rognés, segments voisins de même mise en forme regroupés.
 * Un paragraphe sans texte donne une liste vide.
 */
export function cleanRuns(runs: readonly Run[]): Run[] {
  const out: Run[] = []
  for (const run of runs) {
    if (run.br) {
      if (out.length > 0 && !out[out.length - 1]?.br) out.push({ text: '', br: true })
      continue
    }
    const text = run.text
      .normalize('NFC')
      .replace(CONTROL, '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\t\u000b\u2028\u2029]/gu, ' ')
      .replace(/ {2,}/gu, ' ')
    if (text === '') continue
    const last = out[out.length - 1]
    const next: Run = { ...run, text }
    if (last && sameFormat(last, next)) last.text = `${last.text}${text}`.replace(/ {2,}/gu, ' ')
    else out.push(next)
  }
  // Rogne les bords : espaces en tête, en queue et autour des sauts de ligne.
  while (out.length > 0 && out[0]?.br) out.shift()
  while (out.length > 0 && out[out.length - 1]?.br) out.pop()
  const first = out[0]
  if (first && !first.br) first.text = first.text.replace(/^[ \u00a0]+/u, '')
  const last = out[out.length - 1]
  if (last && !last.br) last.text = last.text.replace(/[ \u00a0]+$/u, '')
  for (let i = 0; i < out.length; i++) {
    const r = out[i] as Run
    if (r.br) {
      const before = out[i - 1]
      const after = out[i + 1]
      if (before && !before.br) before.text = before.text.replace(/[ \u00a0]+$/u, '')
      if (after && !after.br) after.text = after.text.replace(/^[ \u00a0]+/u, '')
    }
  }
  return out.filter((r) => r.br || r.text !== '')
}

/** Séparateur de scène écrit à la main (« * * * », « --- », « ❦ »…). */
export function isBreakText(text: string): boolean {
  const t = text.trim()
  return (
    /^(?:\*\s*){3,}$/u.test(t) ||
    /^(?:-\s*){3,}$/u.test(t) ||
    /^(?:_\s*){3,}$/u.test(t) ||
    /^(?:=\s*){3,}$/u.test(t) ||
    /^(?:~\s*){3,}$/u.test(t) ||
    /^(?:[•·]\s*){1,5}$/u.test(t) ||
    /^[*#§❦✦⁂※]$/u.test(t)
  )
}

// ───────────────────────── Titres écrits à la main ─────────────────────────

const NUMBER_WORD =
  '(?:\\d+(?:er|ère|e|ème)?|[ivxlcdm]+|premi(?:er|ère)|second(?:e)?|deuxième|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième|onzième|douzième|unique)'
const PART_TITLE = new RegExp(
  `^(?:(?:partie|livre|tome)\\s+${NUMBER_WORD}\\b.*|${NUMBER_WORD}\\s+(?:partie|livre|tome)\\b.*)$`,
  'iu'
)
const CHAPTER_TITLE = new RegExp(`^(?:chapitre|chap\\.?)\\s+${NUMBER_WORD}\\b.*$`, 'iu')
const SPECIAL_TITLE =
  /^(?:prologue|épilogue|epilogue|préface|avant-propos|postface|interlude|dédicace|remerciements|introduction|conclusion)(?:\s*[:–—-]\s*\S.{0,60})?$/iu
const NUMBER_ONLY = /^(?:[IVXLC]{1,6}|\d{1,3})\.?$/u

/** Niveau d'un titre écrit à la main (101 partie, 102 chapitre), ou null. */
export function detectedLevel(text: string): number | null {
  const t = text.trim()
  if (t === '' || t.length > 80 || t.includes('\n')) return null
  if (PART_TITLE.test(t)) return 101
  if (CHAPTER_TITLE.test(t) || SPECIAL_TITLE.test(t) || NUMBER_ONLY.test(t)) return 102
  return null
}

/** Remplace les paragraphes qui ressemblent à un titre (« Chapitre 3 », « Prologue »…) par des titres. */
export function detectTitles(blocks: readonly ImportBlock[]): ImportBlock[] {
  return blocks.map((block) => {
    if (block.t !== 'p') return block
    const level = detectedLevel(runsText(block.runs))
    return level === null ? block : { t: 'heading', level, runs: block.runs }
  })
}

// ───────────────────────── Typographie ─────────────────────────

function frenchRuns(runs: Run[]): Run[] {
  const texts = frenchizeSegments(runs.map((r) => r.text))
  return runs.map((r, i) => ({ ...r, text: texts[i] ?? r.text }))
}

/** Typographie française sur tout le texte (guillemets, apostrophes, espaces insécables). */
export function frenchizeBlocks(blocks: readonly ImportBlock[]): ImportBlock[] {
  return blocks.map((b): ImportBlock => {
    switch (b.t) {
      case 'heading':
      case 'p':
        return { ...b, runs: frenchRuns(b.runs) }
      case 'quote':
        return { t: 'quote', paras: b.paras.map(frenchRuns) }
      case 'list':
        return { t: 'list', ordered: b.ordered, items: b.items.map(frenchRuns) }
      case 'break':
        return b
    }
  })
}

// ───────────────────────── Texte et document ─────────────────────────

export function blocksText(blocks: readonly ImportBlock[]): string {
  const lines: string[] = []
  for (const b of blocks) {
    switch (b.t) {
      case 'heading':
      case 'p':
        lines.push(runsText(b.runs))
        break
      case 'quote':
        for (const p of b.paras) lines.push(runsText(p))
        break
      case 'list':
        for (const item of b.items) lines.push(runsText(item))
        break
      case 'break':
        break
    }
  }
  return lines.join('\n')
}

export function blocksWords(blocks: readonly ImportBlock[]): number {
  return countWords(blocksText(blocks))
}

type PmNode = Record<string, unknown>

function inline(runs: readonly Run[]): PmNode[] {
  return runs.map((run): PmNode => {
    if (run.br) return { type: 'hardBreak' }
    const marks: PmNode[] = []
    if (run.bold) marks.push({ type: 'bold' })
    if (run.italic) marks.push({ type: 'italic' })
    if (run.underline) marks.push({ type: 'underline' })
    return marks.length > 0
      ? { type: 'text', text: run.text, marks }
      : { type: 'text', text: run.text }
  })
}

const paragraph = (runs: readonly Run[]): PmNode => ({ type: 'paragraph', content: inline(runs) })

function toNode(block: ImportBlock, headingBase: number): PmNode {
  switch (block.t) {
    case 'heading':
      return {
        type: 'heading',
        attrs: { level: Math.min(3, Math.max(1, block.level - headingBase)) },
        content: inline(block.runs)
      }
    case 'p':
      return paragraph(block.runs)
    case 'quote':
      return { type: 'blockquote', content: block.paras.map(paragraph) }
    case 'list':
      return {
        type: block.ordered ? 'orderedList' : 'bulletList',
        content: block.items.map((item) => ({ type: 'listItem', content: [paragraph(item)] }))
      }
    case 'break':
      return { type: 'sceneBreak' }
  }
}

/**
 * Document de l'éditeur (JSON ProseMirror sérialisé) pour les blocs d'une scène. Les intertitres
 * sont ramenés aux niveaux 1 à 3, relativement au niveau le plus haut présent dans la scène.
 */
export function blocksToDocJson(blocks: readonly ImportBlock[]): string {
  const levels = blocks.flatMap((b) => (b.t === 'heading' ? [b.level] : []))
  const base = levels.length > 0 ? Math.min(...levels) - 1 : 0
  const content = blocks.map((b) => toNode(b, base))
  return JSON.stringify({
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }]
  })
}
