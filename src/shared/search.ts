/** Recherche avancée (phase 8) : types partagés entre le processus principal et l'interface. */
import type { PlanChange } from './project'

/** Zones où l'on cherche. */
export const SEARCH_SOURCES = ['manuscript', 'outline', 'world', 'research'] as const
export type SearchSource = (typeof SEARCH_SOURCES)[number]

export function isSearchSource(value: unknown): value is SearchSource {
  return typeof value === 'string' && (SEARCH_SOURCES as readonly string[]).includes(value)
}

export const SEARCH_LIMITS = {
  /** Longueur maximale de la recherche et du remplacement (caractères). */
  textChars: 500,
  replacementChars: 5_000,
  /** Occurrences renvoyées au total (au-delà : « résultats tronqués »). */
  maxHits: 2_000,
  /** Occurrences détaillées par élément (le décompte, lui, reste exact). */
  maxHitsPerGroup: 100,
  /** Occurrences cherchées par paragraphe ou champ (protège d'une expression qui trouve tout). */
  maxHitsPerBlock: 500,
  /** Caractères de contexte de part et d'autre d'une occurrence. */
  contextChars: 48,
  /** Délai accordé à une recherche (une expression régulière catastrophique est interrompue). */
  timeoutMs: 4_000,
  maxFilterIds: 500,
  filterText: 200,
  savedSearches: 200,
  savedSearchName: 80,
  /** Remplacements annulables conservés. */
  replaceHistory: 10
} as const

export interface SearchOptions {
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
  /** Vrai : « é » et « e » sont distincts. Faux (défaut) : les accents sont ignorés. */
  matchAccents: boolean
}

export interface SearchFilters {
  /** Éléments du plan ayant l'un de ces statuts. */
  statusIds: number[]
  /** Éléments du plan ou documents portant l'une de ces étiquettes. */
  tagIds: number[]
  /** Point de vue / lieu (texte exact, sans casse ni accents). Vide : pas de filtre. */
  pov: string
  location: string
  /** Scènes où apparaît l'une de ces fiches (personnage, lieu…). */
  entityIds: number[]
  /** Dernière modification (jours locaux AAAA-MM-JJ, bornes incluses). */
  modifiedFrom: string | null
  modifiedTo: string | null
  /** Seulement ce chapitre / cette partie / cette scène (et ce qu'elle contient). */
  underNodeId: number | null
  /** Éléments du plan écartés (exclusion de portions). */
  excludedNodeIds: number[]
}

export interface SearchQuery {
  text: string
  options: SearchOptions
  sources: SearchSource[]
  filters: SearchFilters
}

export const DEFAULT_SEARCH_OPTIONS: SearchOptions = {
  caseSensitive: false,
  wholeWord: false,
  regex: false,
  matchAccents: false
}

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  statusIds: [],
  tagIds: [],
  pov: '',
  location: '',
  entityIds: [],
  modifiedFrom: null,
  modifiedTo: null,
  underNodeId: null,
  excludedNodeIds: []
}

export function defaultSearchQuery(): SearchQuery {
  return {
    text: '',
    options: { ...DEFAULT_SEARCH_OPTIONS },
    sources: [...SEARCH_SOURCES],
    filters: { ...DEFAULT_SEARCH_FILTERS }
  }
}

/** Vrai si un filtre propre au plan est actif (il écarte alors le Monde et la Recherche). */
export function hasPlanFilter(f: SearchFilters): boolean {
  return (
    f.statusIds.length > 0 ||
    f.pov !== '' ||
    f.location !== '' ||
    f.entityIds.length > 0 ||
    f.underNodeId !== null ||
    f.excludedNodeIds.length > 0
  )
}

/** Champ où se trouve une occurrence. */
export type SearchField =
  | 'text'
  | 'title'
  | 'synopsis'
  | 'notes'
  | 'name'
  | 'alias'
  | 'summary'
  | 'field'
  | 'answer'
  | 'custom'
  | 'timeline'
  | 'body'
  | 'url'
  | 'source'
  | 'caption'
  | 'file'

export interface SearchHit {
  /** Identifiant de l'occurrence dans son élément (stable tant que le texte ne change pas). */
  key: string
  field: SearchField
  /** Précision éventuelle : clé du champ de fiche, intitulé d'un champ libre… */
  detail: string
  /** Numéro du paragraphe (texte d'une scène) ; 0 ailleurs. */
  block: number
  /** Position dans le paragraphe ou le champ (unités UTF-16). */
  start: number
  end: number
  before: string
  match: string
  after: string
  /** Texte qui remplacerait l'occurrence (aperçu d'un remplacement). */
  replacement?: string
}

export type SearchTarget = 'node' | 'entity' | 'research'

export interface SearchGroup {
  source: SearchSource
  target: SearchTarget
  id: number
  title: string
  /** Chemin dans le plan (« Partie › Chapitre »), catégorie d'une fiche, type d'un document. */
  path: string
  /** Date de dernière modification, pour détecter un texte changé depuis l'aperçu. */
  revision: string
  hitCount: number
  hits: SearchHit[]
}

export interface SearchResults {
  groups: SearchGroup[]
  /** Total des occurrences trouvées (peut dépasser ce que `groups` détaille). */
  totalHits: number
  truncated: boolean
  elapsedMs: number
}

export interface SavedSearch {
  id: number
  name: string
  query: SearchQuery
  position: number
}

export interface ReplaceRequest {
  query: SearchQuery
  replacement: string
  /** Occurrences écartées par l'auteur : « <id de l'élément>|<clé de l'occurrence> ». */
  excluded: string[]
  /** Date de modification de chaque élément quand l'aperçu a été fait : « <id> » → date. */
  revisions: Record<string, string>
}

export interface ReplaceOutcome {
  batchId: number | null
  hits: number
  nodes: number
  /** Éléments laissés tels quels : modifiés depuis l'aperçu. */
  stale: number
  change: PlanChange
}

export interface ReplaceBatch {
  id: number
  search: string
  replacement: string
  hits: number
  nodes: number
  createdAt: string
  undone: boolean
}

export interface UndoOutcome {
  restored: number
  /** Éléments modifiés depuis le remplacement : laissés tels quels. */
  skipped: number
  change: PlanChange
}

export function excludedKey(id: number, hitKey: string): string {
  return `${id}|${hitKey}`
}

/** Identifiant d'une occurrence dans son élément (le même à la recherche et au remplacement). */
export function hitKey(field: SearchField, detail: string, block: number, start: number): string {
  return `${field}:${detail}:${block}:${start}`
}

/** Écarte tout un élément (toutes ses occurrences) d'un remplacement. */
export const EXCLUDE_ALL = '*'

/** Plafond de recherche des occurrences d'un paragraphe lors d'un remplacement (jamais tronqué en pratique). */
export const REPLACE_MAX_PER_BLOCK = 100_000
