import { create } from 'zustand'
import { AppError, isErrorCode, type ErrorCode } from '@shared/errors'
import {
  defaultSearchQuery,
  EXCLUDE_ALL,
  excludedKey,
  isSearchSource,
  type ReplaceBatch,
  type SavedSearch,
  type SearchFilters,
  type SearchGroup,
  type SearchHit,
  type SearchOptions,
  type SearchQuery,
  type SearchResults,
  type SearchSource
} from '@shared/search'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { useProjectStore } from './project-store'

/** Délai entre la dernière frappe et la recherche (la recherche est instantanée au-delà). */
const SEARCH_DELAY_MS = 250

/** Demande d'affichage d'une occurrence dans l'éditeur (traitée une fois). */
export interface RevealRequest {
  nonce: number
  nodeId: number
  block: number
  start: number
  end: number
}

export interface ReplaceNotice {
  kind: 'replaced' | 'undone'
  hits: number
  nodes: number
  /** Éléments laissés tels quels (modifiés depuis l'aperçu ou depuis le remplacement). */
  skipped: number
}

export interface CurrentHit {
  target: SearchGroup['target']
  id: number
  key: string
}

interface SearchState {
  open: boolean
  query: SearchQuery
  replaceMode: boolean
  replacement: string
  filtersOpen: boolean
  results: SearchResults | null
  loading: boolean
  errorCode: ErrorCode | null
  /** Occurrences écartées du remplacement : « <id>|<clé> » ou « <id>|* » (élément entier). */
  excluded: string[]
  saved: SavedSearch[]
  batches: ReplaceBatch[]
  current: CurrentHit | null
  reveal: RevealRequest | null
  notice: ReplaceNotice | null
  /** Aperçu en cours de confirmation (le remplacement attend la validation de l'auteur). */
  confirming: boolean

  openPanel: (options?: { replace?: boolean; text?: string }) => void
  closePanel: () => void
  reset: () => void
  setText: (text: string) => void
  setOptions: (patch: Partial<SearchOptions>) => void
  setFilters: (patch: Partial<SearchFilters>) => void
  toggleSource: (source: SearchSource) => void
  setReplaceMode: (on: boolean) => void
  setReplacement: (text: string) => void
  setFiltersOpen: (open: boolean) => void
  /** Relance la recherche tout de suite (sans attendre la fin de la frappe). */
  runNow: () => Promise<void>
  loadQuery: (query: SearchQuery) => void
  toggleExcluded: (id: number, hitKey: string) => void
  toggleGroupExcluded: (id: number) => void
  excludeFromSearch: (nodeId: number) => void
  setConfirming: (on: boolean) => void
  replaceAll: () => Promise<void>
  loadBatches: () => Promise<void>
  undo: (batchId: number) => Promise<void>
  loadSaved: () => Promise<void>
  saveCurrent: (name: string) => Promise<boolean>
  updateSaved: (id: number, patch: { name?: string; query?: SearchQuery }) => Promise<void>
  deleteSaved: (id: number) => Promise<void>
  setCurrent: (hit: CurrentHit | null) => void
  requestReveal: (request: Omit<RevealRequest, 'nonce'>) => void
  clearReveal: (nonce: number) => void
  dismissNotice: () => void
  clearError: () => void
}

function codeOf(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code
  const code = (error as { code?: unknown } | null)?.code
  return isErrorCode(code) ? code : 'unknown'
}

let timer: ReturnType<typeof setTimeout> | null = null
let ticket = 0
let revealNonce = 0

function initial(): Pick<
  SearchState,
  | 'open'
  | 'query'
  | 'replaceMode'
  | 'replacement'
  | 'filtersOpen'
  | 'results'
  | 'loading'
  | 'errorCode'
  | 'excluded'
  | 'saved'
  | 'batches'
  | 'current'
  | 'reveal'
  | 'notice'
  | 'confirming'
> {
  return {
    open: false,
    query: defaultSearchQuery(),
    replaceMode: false,
    replacement: '',
    filtersOpen: false,
    results: null,
    loading: false,
    errorCode: null,
    excluded: [],
    saved: [],
    batches: [],
    current: null,
    reveal: null,
    notice: null,
    confirming: false
  }
}

/** Toutes les occurrences affichées, dans l'ordre (pour passer à la suivante / précédente). */
export function flatHits(results: SearchResults | null): { group: SearchGroup; hit: SearchHit }[] {
  if (!results) return []
  return results.groups.flatMap((group) => group.hits.map((hit) => ({ group, hit })))
}

/** Occurrences que « Remplacer » modifierait : éléments du plan, hors occurrences et éléments écartés. */
export function replaceCount(results: SearchResults | null, excluded: readonly string[]): number {
  if (!results) return 0
  const skip = new Set(excluded)
  let total = 0
  for (const group of results.groups) {
    if (group.target !== 'node' || skip.has(excludedKey(group.id, EXCLUDE_ALL))) continue
    const hidden = group.hits.filter((h) => skip.has(excludedKey(group.id, h.key))).length
    total += group.hitCount - hidden
  }
  return total
}

export const useSearchStore = create<SearchState>()((set, get) => {
  const schedule = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void get().runNow()
    }, SEARCH_DELAY_MS)
  }

  const run = async (): Promise<void> => {
    const { query, replaceMode, replacement } = get()
    const mine = ++ticket
    if (query.text.trim() === '' || query.sources.length === 0) {
      set({ results: null, loading: false, errorCode: null, current: null })
      return
    }
    set({ loading: true })
    try {
      await flushAll() // la recherche lit le texte enregistré : celui en cours de frappe d'abord
      const results = unwrap(await api().search.run(query, replaceMode ? replacement : null))
      if (mine !== ticket) return // une recherche plus récente a pris le relais
      set({ results, loading: false, errorCode: null })
    } catch (error) {
      if (mine !== ticket) return
      set({ results: null, loading: false, errorCode: codeOf(error), current: null })
    }
  }

  return {
    ...initial(),

    openPanel: (options = {}) => {
      set((s) => ({
        open: true,
        replaceMode: options.replace ?? s.replaceMode,
        query: options.text !== undefined ? { ...s.query, text: options.text } : s.query
      }))
      if (options.text !== undefined) schedule()
      void get().loadBatches()
    },
    closePanel: () => set({ open: false, confirming: false }),
    reset: () => {
      if (timer) clearTimeout(timer)
      timer = null
      ticket++
      set(initial())
    },

    setText: (text) => {
      set((s) => ({ query: { ...s.query, text }, excluded: [] }))
      schedule()
    },
    setOptions: (patch) => {
      set((s) => ({
        query: { ...s.query, options: { ...s.query.options, ...patch } },
        excluded: []
      }))
      schedule()
    },
    setFilters: (patch) => {
      set((s) => ({
        query: { ...s.query, filters: { ...s.query.filters, ...patch } },
        excluded: []
      }))
      schedule()
    },
    toggleSource: (source) => {
      set((s) => {
        const on = s.query.sources.includes(source)
        const sources = on
          ? s.query.sources.filter((x) => x !== source)
          : [...s.query.sources, source].filter(isSearchSource)
        return { query: { ...s.query, sources }, excluded: [] }
      })
      schedule()
    },
    setReplaceMode: (replaceMode) => {
      set({ replaceMode, confirming: false })
      schedule()
    },
    setReplacement: (replacement) => {
      set({ replacement })
      schedule()
    },
    setFiltersOpen: (filtersOpen) => set({ filtersOpen }),
    runNow: run,
    loadQuery: (query) => {
      set({ query, excluded: [], open: true })
      void run()
    },

    toggleExcluded: (id, hitKey) =>
      set((s) => {
        const key = excludedKey(id, hitKey)
        return {
          excluded: s.excluded.includes(key)
            ? s.excluded.filter((k) => k !== key)
            : [...s.excluded, key]
        }
      }),
    toggleGroupExcluded: (id) =>
      set((s) => {
        const key = excludedKey(id, EXCLUDE_ALL)
        return {
          excluded: s.excluded.includes(key)
            ? s.excluded.filter((k) => k !== key)
            : [...s.excluded, key]
        }
      }),
    excludeFromSearch: (nodeId) => {
      get().setFilters({
        excludedNodeIds: [...new Set([...get().query.filters.excludedNodeIds, nodeId])]
      })
    },
    setConfirming: (confirming) => set({ confirming }),

    replaceAll: async () => {
      const { query, replacement, excluded, results } = get()
      if (!results) return
      set({ confirming: false, loading: true })
      try {
        await flushAll()
        const outcome = unwrap(
          await api().search.replace({
            query,
            replacement,
            excluded,
            revisions: Object.fromEntries(
              results.groups
                .filter((g) => g.target === 'node')
                .map((g) => [String(g.id), g.revision])
            )
          })
        )
        useProjectStore.getState().applyPlanChange(outcome.change)
        set({
          notice: {
            kind: 'replaced',
            hits: outcome.hits,
            nodes: outcome.nodes,
            skipped: outcome.stale
          },
          excluded: []
        })
        await get().loadBatches()
        await run()
      } catch (error) {
        set({ loading: false, errorCode: codeOf(error) })
      }
    },

    loadBatches: async () => {
      try {
        set({ batches: unwrap(await api().search.batches()) })
      } catch {
        /* l'historique est secondaire : on garde l'ancien */
      }
    },
    undo: async (batchId) => {
      try {
        await flushAll()
        const outcome = unwrap(await api().search.undo(batchId))
        useProjectStore.getState().applyPlanChange(outcome.change)
        set({
          notice: {
            kind: 'undone',
            hits: 0,
            nodes: outcome.restored,
            skipped: outcome.skipped
          }
        })
        await get().loadBatches()
        await run()
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    loadSaved: async () => {
      try {
        set({ saved: unwrap(await api().search.savedList()) })
      } catch {
        /* liste secondaire */
      }
    },
    saveCurrent: async (name) => {
      try {
        set({ saved: unwrap(await api().search.savedCreate(name, get().query)) })
        return true
      } catch (error) {
        set({ errorCode: codeOf(error) })
        return false
      }
    },
    updateSaved: async (id, patch) => {
      try {
        set({ saved: unwrap(await api().search.savedUpdate(id, patch)) })
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },
    deleteSaved: async (id) => {
      try {
        set({ saved: unwrap(await api().search.savedDelete(id)) })
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    setCurrent: (current) => set({ current }),
    requestReveal: (request) => set({ reveal: { ...request, nonce: ++revealNonce } }),
    clearReveal: (nonce) => set((s) => (s.reveal?.nonce === nonce ? { reveal: null } : s)),
    dismissNotice: () => set({ notice: null }),
    clearError: () => set({ errorCode: null })
  }
})
