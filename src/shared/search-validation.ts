import { AppError } from './errors'
import {
  DEFAULT_SEARCH_FILTERS,
  isSearchSource,
  SEARCH_LIMITS,
  type ReplaceRequest,
  type SearchFilters,
  type SearchOptions,
  type SearchQuery,
  type SearchSource
} from './search'

/** Validation des données de recherche reçues de l'interface (jamais de confiance a priori). */

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  return value as Record<string, unknown>
}

function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new AppError('invalid-input')
  return value
}

function idList(value: unknown): number[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > SEARCH_LIMITS.maxFilterIds) {
    throw new AppError('invalid-input')
  }
  const ids = new Set<number>()
  for (const v of value as unknown[]) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0) throw new AppError('invalid-input')
    ids.add(v)
  }
  return [...ids]
}

function filterText(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.length > SEARCH_LIMITS.filterText) {
    throw new AppError('invalid-input')
  }
  return value.trim()
}

/** Jour local AAAA-MM-JJ valide, ou null. */
function day(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    throw new AppError('invalid-input')
  }
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError('invalid-input')
  }
  return value
}

function optionalId(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseSearchOptions(value: unknown): SearchOptions {
  const v = record(value)
  return {
    caseSensitive: flag(v['caseSensitive']),
    wholeWord: flag(v['wholeWord']),
    regex: flag(v['regex']),
    matchAccents: flag(v['matchAccents'])
  }
}

export function parseSearchFilters(value: unknown): SearchFilters {
  if (value === undefined || value === null) return { ...DEFAULT_SEARCH_FILTERS }
  const v = record(value)
  return {
    statusIds: idList(v['statusIds']),
    tagIds: idList(v['tagIds']),
    pov: filterText(v['pov']),
    location: filterText(v['location']),
    entityIds: idList(v['entityIds']),
    modifiedFrom: day(v['modifiedFrom']),
    modifiedTo: day(v['modifiedTo']),
    underNodeId: optionalId(v['underNodeId']),
    excludedNodeIds: idList(v['excludedNodeIds'])
  }
}

/** Texte cherché : non vide, borné ; les espaces de début et de fin sont conservées (elles comptent). */
export function parseSearchText(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > SEARCH_LIMITS.textChars) {
    throw new AppError('invalid-input')
  }
  if (value.trim().length === 0) throw new AppError('invalid-input')
  return value
}

export function parseSearchQuery(value: unknown): SearchQuery {
  const v = record(value)
  const rawSources = v['sources']
  if (!Array.isArray(rawSources) || rawSources.length > 4) throw new AppError('invalid-input')
  const sources: SearchSource[] = []
  for (const s of rawSources as unknown[]) {
    if (!isSearchSource(s)) throw new AppError('invalid-input')
    if (!sources.includes(s)) sources.push(s)
  }
  return {
    text: parseSearchText(v['text']),
    options: parseSearchOptions(v['options']),
    sources,
    filters: parseSearchFilters(v['filters'])
  }
}

export function parseReplacement(value: unknown): string {
  if (typeof value !== 'string' || value.length > SEARCH_LIMITS.replacementChars) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseReplaceRequest(value: unknown): ReplaceRequest {
  const v = record(value)
  const excluded = v['excluded']
  if (!Array.isArray(excluded) || excluded.length > SEARCH_LIMITS.maxHits * 2) {
    throw new AppError('invalid-input')
  }
  const exclusions: string[] = []
  for (const e of excluded as unknown[]) {
    if (typeof e !== 'string' || e.length > 200) throw new AppError('invalid-input')
    exclusions.push(e)
  }
  const rawRevisions = record(v['revisions'])
  const revisions: Record<string, string> = {}
  const entries = Object.entries(rawRevisions)
  if (entries.length > 20_000) throw new AppError('invalid-input')
  for (const [id, date] of entries) {
    if (!/^\d{1,12}$/u.test(id) || typeof date !== 'string' || date.length > 40) {
      throw new AppError('invalid-input')
    }
    revisions[id] = date
  }
  return {
    query: parseSearchQuery(v['query']),
    replacement: parseReplacement(v['replacement']),
    excluded: exclusions,
    revisions
  }
}

export function parseSavedSearchName(value: unknown): string {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const name = value.trim()
  if (name.length === 0 || name.length > SEARCH_LIMITS.savedSearchName) {
    throw new AppError('invalid-input')
  }
  return name
}
