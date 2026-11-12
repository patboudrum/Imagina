/** Import d'un manuscrit (DOCX, Markdown, texte) : types, bornes et validation partagés. */
import { AppError } from './errors'
import type { NodeKind, PlanChange } from './project'

export type ImportFormat = 'docx' | 'md' | 'txt'
export const IMPORT_FORMATS: readonly ImportFormat[] = ['docx', 'md', 'txt']

export const IMPORT_LIMITS = {
  /** Taille maximale du fichier choisi. */
  fileBytes: 64 * 1024 * 1024,
  /** Taille maximale du XML d'un document Word une fois décompressé. */
  docxXmlBytes: 128 * 1024 * 1024,
  /** Nombre maximal de paragraphes lus. */
  blocks: 400_000,
  /** Nombre maximal d'éléments (parties, chapitres, scènes) créés par un import. */
  nodes: 3_000,
  /** Longueur de l'extrait montré dans l'aperçu. */
  excerptChars: 110
} as const

/**
 * Niveaux de titre. 0 = style « Titre » de Word ; 1 à 9 = Titre 1 à Titre 9 (ou `#` à `######`) ;
 * les deux derniers sont des titres écrits à la main (« Partie II », « Chapitre 3 ») repérés
 * dans le texte quand l'option est cochée.
 */
export const DETECTED_PART_LEVEL = 101
export const DETECTED_CHAPTER_LEVEL = 102

export function isImportLevel(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    ((value >= 0 && value <= 9) ||
      value === DETECTED_PART_LEVEL ||
      value === DETECTED_CHAPTER_LEVEL)
  )
}

export interface ImportOptions {
  /** Niveau de titre qui ouvre un chapitre ; null = pas de chapitres (un seul, au nom du fichier). */
  chapterLevel: number | null
  /** Une nouvelle scène à chaque séparateur (« * * * »). Sinon le séparateur reste dans le texte. */
  splitOnBreaks: boolean
  /** Une nouvelle scène à chaque intertitre du niveau juste sous les chapitres. */
  splitOnSubheadings: boolean
  /** Repérer les titres écrits à la main (« Chapitre 3 », « Prologue », « Deuxième partie »). */
  detectTitles: boolean
  /** Mettre le texte en typographie française (guillemets, apostrophes, espaces insécables). */
  typography: boolean
}

export interface ImportLevelInfo {
  level: number
  count: number
  /** Premier titre de ce niveau, pour aider à choisir. */
  sample: string
}

export interface ImportPreviewNode {
  /** Rang dans l'aperçu (ordre de lecture) : sert à écarter un élément. */
  key: number
  depth: number
  kind: NodeKind
  title: string
  /** Mots du texte (scènes seulement). */
  words: number
  /** Début du texte (scènes seulement). */
  excerpt: string
}

export interface ImportWarnings {
  /** Images présentes dans le document (non importées). */
  images: number
  /** Notes de bas de page ou de fin (non importées). */
  footnotes: number
  /** Tableaux (importés comme de simples paragraphes). */
  tables: number
  /** Le fichier n'était pas en UTF-8 : il a été lu avec cet encodage. */
  encoding: string | null
}

export interface ImportPreview {
  /** Désigne l'import en attente côté processus principal (un seul à la fois). */
  token: string
  fileName: string
  format: ImportFormat
  /** Options réellement appliquées à cet aperçu. */
  options: ImportOptions
  /** Niveaux de titre trouvés (avec les titres repérés si l'option est cochée). */
  levels: ImportLevelInfo[]
  /** Niveau qui ouvrirait une scène avec « couper aux intertitres » ; null s'il n'y en a pas. */
  sceneLevel: number | null
  /** Le document contient au moins un séparateur de scènes. */
  hasBreaks: boolean
  /** Des titres écrits à la main ont été repérés (l'option a un effet). */
  hasDetectableTitles: boolean
  nodes: ImportPreviewNode[]
  totals: { parts: number; chapters: number; scenes: number; words: number }
  warnings: ImportWarnings
}

export interface ImportApplyInput {
  token: string
  options: ImportOptions
  /** Éléments de l'aperçu à ne pas importer (un élément écarté emporte ce qu'il contient). */
  excluded: number[]
  /** Partie d'accueil (seulement si l'import ne crée pas de partie) ; null = fin du manuscrit. */
  parentId: number | null
}

export interface ImportResult {
  parts: number
  chapters: number
  scenes: number
  words: number
}

// ───────────────────────── Validation ─────────────────────────

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  return value as Record<string, unknown>
}

function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new AppError('invalid-input')
  return value
}

export function parseImportToken(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f-]{8,64}$/u.test(value)) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseImportOptions(value: unknown): ImportOptions {
  const v = record(value)
  const level = v['chapterLevel']
  if (level !== null && !isImportLevel(level)) throw new AppError('invalid-input')
  return {
    chapterLevel: level,
    splitOnBreaks: bool(v['splitOnBreaks']),
    splitOnSubheadings: bool(v['splitOnSubheadings']),
    detectTitles: bool(v['detectTitles']),
    typography: bool(v['typography'])
  }
}

export function parseImportApply(value: unknown): ImportApplyInput {
  const v = record(value)
  const excluded = v['excluded']
  if (!Array.isArray(excluded) || excluded.length > IMPORT_LIMITS.nodes) {
    throw new AppError('invalid-input')
  }
  for (const key of excluded) {
    if (typeof key !== 'number' || !Number.isInteger(key) || key < 0) {
      throw new AppError('invalid-input')
    }
  }
  const parentId = v['parentId']
  if (
    parentId !== null &&
    (typeof parentId !== 'number' || !Number.isInteger(parentId) || parentId <= 0)
  ) {
    throw new AppError('invalid-input')
  }
  return {
    token: parseImportToken(v['token']),
    options: parseImportOptions(v['options']),
    excluded: [...new Set(excluded as number[])],
    parentId
  }
}

// ───────────────────────── Aperçu : éléments écartés ─────────────────────────

/** Clés réellement écartées : celles demandées et tout ce qu'elles contiennent. */
export function effectiveExclusion(
  nodes: readonly ImportPreviewNode[],
  excluded: ReadonlySet<number>
): Set<number> {
  const out = new Set<number>()
  let cutDepth: number | null = null
  for (const node of nodes) {
    if (cutDepth !== null && node.depth > cutDepth) {
      out.add(node.key)
      continue
    }
    cutDepth = null
    if (excluded.has(node.key)) {
      out.add(node.key)
      cutDepth = node.depth
    }
  }
  return out
}

/** Ce qui serait créé une fois les éléments écartés retirés. */
export function countImport(
  nodes: readonly ImportPreviewNode[],
  excluded: ReadonlySet<number>
): ImportResult {
  const out = effectiveExclusion(nodes, excluded)
  const result: ImportResult = { parts: 0, chapters: 0, scenes: 0, words: 0 }
  for (const node of nodes) {
    if (out.has(node.key)) continue
    if (node.kind === 'part') result.parts++
    else if (node.kind === 'chapter') result.chapters++
    else {
      result.scenes++
      result.words += node.words
    }
  }
  return result
}

/** Résultat d'un import : le plan complet (comme toute opération de structure) et ce qui a été créé. */
export interface ImportOutcome {
  change: PlanChange
  result: ImportResult
}
