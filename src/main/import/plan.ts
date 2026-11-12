import { AppError } from '@shared/errors'
import {
  DETECTED_CHAPTER_LEVEL,
  DETECTED_PART_LEVEL,
  IMPORT_LIMITS,
  effectiveExclusion,
  type ImportLevelInfo,
  type ImportOptions,
  type ImportPreviewNode
} from '@shared/import'
import type { NodeKind } from '@shared/project'
import { LIMITS } from '@shared/validation'
import {
  blocksText,
  blocksToDocJson,
  blocksWords,
  cleanRuns,
  detectedLevel,
  detectTitles,
  frenchizeBlocks,
  runsText,
  type ImportBlock
} from './model'

/**
 * Du flux de blocs au plan : parties, chapitres, scènes. Le même code sert à l'aperçu et à
 * l'import (l'import refait le calcul : il ne fait jamais confiance à l'aperçu).
 */

/** Mots écrits dans les éléments créés (le contenu d'un projet est en français). */
export const IMPORT_TITLES = {
  scene: 'Scène',
  chapter: 'Chapitre',
  preamble: 'Début du document'
} as const

export interface PlanNode {
  kind: NodeKind
  title: string
  children: PlanNode[]
  /** Scènes seulement. */
  blocks?: ImportBlock[]
}

export interface Plan {
  roots: PlanNode[]
  /** Niveau d'intertitre qui ouvre une scène avec « couper aux intertitres » ; null s'il n'y en a pas. */
  sceneLevel: number | null
}

/** Blocs prêts à être découpés : titres repérés si demandé, typographie si demandée. */
export function prepareBlocks(
  blocks: readonly ImportBlock[],
  options: ImportOptions
): ImportBlock[] {
  let out: ImportBlock[] = options.detectTitles ? detectTitles(blocks) : [...blocks]
  if (options.typography) out = frenchizeBlocks(out)
  return out
}

function titleOf(block: ImportBlock | undefined, fallback: string): string {
  if (block?.t !== 'heading') return fallback
  const text = runsText(cleanRuns(block.runs)).replace(/\s+/gu, ' ').trim()
  return Array.from(text).slice(0, LIMITS.nodeTitle).join('') || fallback
}

/** Niveaux de titres présents (avec leur nombre et un exemple). */
export function levelsOf(blocks: readonly ImportBlock[]): ImportLevelInfo[] {
  const map = new Map<number, ImportLevelInfo>()
  for (const b of blocks) {
    if (b.t !== 'heading') continue
    const info = map.get(b.level)
    if (info) info.count++
    else map.set(b.level, { level: b.level, count: 1, sample: titleOf(b, '') })
  }
  return [...map.values()].sort((a, b) => a.level - b.level)
}

/** Réglages proposés d'office : le niveau de titre le plus fréquent (parmi 1 à 3), sinon les titres repérés. */
export function defaultOptions(blocks: readonly ImportBlock[]): ImportOptions {
  const styled = levelsOf(blocks).filter((l) => l.level >= 1 && l.level <= 9)
  const candidates = styled.filter((l) => l.level <= 3)
  const best = [...candidates].sort((a, b) => b.count - a.count || a.level - b.level)[0]
  const found = levelsOf(detectTitles(blocks)).filter((l) => l.level > 100)
  const detectedChapters = found.find((l) => l.level === DETECTED_CHAPTER_LEVEL)?.count ?? 0
  const useStyled = best !== undefined && best.count >= 2
  const useDetected = !useStyled && detectedChapters >= 1
  return {
    chapterLevel: useStyled ? best.level : useDetected ? DETECTED_CHAPTER_LEVEL : null,
    splitOnBreaks: blocks.some((b) => b.t === 'break'),
    splitOnSubheadings: false,
    detectTitles: useDetected,
    typography: false
  }
}

/** Vrai si l'option « repérer les titres » changerait quelque chose. */
export function hasDetectableTitles(blocks: readonly ImportBlock[]): boolean {
  return blocks.some((b) => b.t === 'p' && detectedLevel(runsText(b.runs)) !== null)
}

interface SceneDraft {
  title: string
  blocks: ImportBlock[]
}

function trimBreaks(blocks: ImportBlock[]): ImportBlock[] {
  let start = 0
  let end = blocks.length
  while (start < end && blocks[start]?.t === 'break') start++
  while (end > start && blocks[end - 1]?.t === 'break') end--
  return blocks.slice(start, end)
}

export function buildPlan(
  rawBlocks: readonly ImportBlock[],
  options: ImportOptions,
  fileTitle: string
): Plan {
  const blocks = prepareBlocks(rawBlocks, options)
  const level = options.chapterLevel
  const isPart = (b: ImportBlock): boolean =>
    b.t === 'heading' &&
    (level === DETECTED_CHAPTER_LEVEL
      ? b.level === DETECTED_PART_LEVEL
      : level !== null && b.level >= 1 && b.level < level)
  const isChapter = (b: ImportBlock): boolean => b.t === 'heading' && b.level === level

  // Niveau d'intertitre qui ouvre une scène : le plus haut niveau « sous » les chapitres.
  const styledBelow = blocks.flatMap((b) =>
    b.t === 'heading' &&
    b.level >= 1 &&
    b.level <= 9 &&
    (level === null || level > 100 || b.level > level)
      ? [b.level]
      : []
  )
  const sceneLevel = styledBelow.length > 0 ? Math.min(...styledBelow) : null
  const isSceneHeading = (b: ImportBlock): boolean =>
    options.splitOnSubheadings && b.t === 'heading' && sceneLevel !== null && b.level === sceneLevel

  const roots: PlanNode[] = []
  let part: PlanNode | null = null
  let chapter: PlanNode | null = null
  let scenes: SceneDraft[] = []
  let nodeCount = 0
  const count = (): void => {
    if (++nodeCount > IMPORT_LIMITS.nodes) throw new AppError('import-too-large')
  }

  const closeChapter = (): void => {
    if (!chapter) return
    const kept = scenes
      .map((s) => ({ title: s.title, blocks: trimBreaks(s.blocks) }))
      .filter((s) => s.blocks.length > 0)
    kept.forEach((s, index) => {
      count()
      chapter?.children.push({
        kind: 'scene',
        title: s.title || `${IMPORT_TITLES.scene} ${index + 1}`,
        children: [],
        blocks: s.blocks
      })
    })
    chapter = null
    scenes = []
  }
  const openChapter = (title: string): void => {
    closeChapter()
    count()
    chapter = { kind: 'chapter', title, children: [] }
    ;(part ? part.children : roots).push(chapter)
    scenes = [{ title: '', blocks: [] }]
  }
  const addToChapter = (b: ImportBlock): void => {
    let current = scenes[scenes.length - 1] as SceneDraft
    if (b.t === 'break' && options.splitOnBreaks) {
      if (current.blocks.length > 0 || current.title !== '') scenes.push({ title: '', blocks: [] })
      return
    }
    if (isSceneHeading(b)) {
      if (current.blocks.length > 0 || current.title !== '') {
        current = { title: '', blocks: [] }
        scenes.push(current)
      }
      current.title = titleOf(b, '')
      return
    }
    current.blocks.push(b)
  }

  if (level === null)
    openChapter(Array.from(fileTitle).slice(0, LIMITS.nodeTitle).join('') || IMPORT_TITLES.preamble)

  let chapterIndex = 0
  for (const b of blocks) {
    if (isPart(b)) {
      closeChapter()
      count()
      part = { kind: 'part', title: titleOf(b, ''), children: [] }
      roots.push(part)
      continue
    }
    if (isChapter(b)) {
      chapterIndex++
      openChapter(titleOf(b, `${IMPORT_TITLES.chapter} ${chapterIndex}`))
      continue
    }
    if (!chapter) {
      // Avant le premier chapitre : le titre du document (style « Titre ») est ignoré, le reste
      // forme un chapitre d'ouverture, s'il y a du texte.
      if (b.t === 'heading' && b.level === 0) continue
      if (b.t === 'break') continue
      openChapter(IMPORT_TITLES.preamble)
    }
    addToChapter(b)
  }
  closeChapter()
  // Une partie ou un chapitre d'ouverture vide ne sert à rien : on le retire.
  const prune = (list: PlanNode[]): PlanNode[] =>
    list.filter(
      (n) =>
        !(n.title === IMPORT_TITLES.preamble && n.kind === 'chapter' && n.children.length === 0)
    )
  roots.splice(0, roots.length, ...prune(roots))
  for (const r of roots) if (r.kind === 'part') r.children = prune(r.children)
  return { roots, sceneLevel }
}

// ───────────────────────── Aperçu et import ─────────────────────────

export interface FlatEntry {
  preview: ImportPreviewNode
  node: PlanNode
}

function excerptOf(blocks: readonly ImportBlock[]): string {
  const text = blocksText(blocks).replace(/\s+/gu, ' ').trim()
  const chars = Array.from(text)
  return chars.length > IMPORT_LIMITS.excerptChars
    ? `${chars.slice(0, IMPORT_LIMITS.excerptChars).join('')}…`
    : text
}

/** Éléments du plan dans l'ordre de lecture, numérotés (la clé désigne un élément dans l'aperçu). */
export function flattenPlan(plan: Plan): FlatEntry[] {
  const out: FlatEntry[] = []
  const visit = (node: PlanNode, depth: number): void => {
    const blocks = node.blocks ?? []
    out.push({
      node,
      preview: {
        key: out.length,
        depth,
        kind: node.kind,
        title: node.title,
        words: node.kind === 'scene' ? blocksWords(blocks) : 0,
        excerpt: node.kind === 'scene' ? excerptOf(blocks) : ''
      }
    })
    for (const child of node.children) visit(child, depth + 1)
  }
  for (const root of plan.roots) visit(root, 0)
  return out
}

/** Élément à insérer (document de l'éditeur déjà construit). */
export interface InsertNode {
  kind: NodeKind
  title: string
  contentJson?: string
  children: InsertNode[]
}

/** Le plan sans les éléments écartés, avec le texte des scènes sous forme de document de l'éditeur. */
export function toInsertTree(plan: Plan, excluded: readonly number[]): InsertNode[] {
  const flat = flattenPlan(plan)
  const skip = effectiveExclusion(
    flat.map((f) => f.preview),
    new Set(excluded)
  )
  const keyOf = new Map(flat.map((f) => [f.node, f.preview.key]))
  const convert = (node: PlanNode): InsertNode[] => {
    if (skip.has(keyOf.get(node) as number)) return []
    const out: InsertNode = {
      kind: node.kind,
      title: node.title,
      children: node.children.flatMap(convert)
    }
    if (node.kind === 'scene') out.contentJson = blocksToDocJson(node.blocks ?? [])
    return [out]
  }
  return plan.roots.flatMap(convert)
}
