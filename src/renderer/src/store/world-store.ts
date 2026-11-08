import { create } from 'zustand'
import { AppError, type ErrorCode, type Result } from '@shared/errors'
import type {
  CategoryPatch,
  EntityPatch,
  EntitySummary,
  EntityRelation,
  WorldCategory,
  WorldChange
} from '@shared/world'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { useGrammarStore } from './grammar-store'
import { useUiStore } from './ui-store'

export interface WorldState {
  loaded: boolean
  categories: WorldCategory[]
  entities: EntitySummary[]
  relations: EntityRelation[]
  selectedId: number | null
  /** Catégorie affichée dans la liste (null = toutes). */
  categoryFilter: number | null
  query: string
  trashOpen: boolean
  /** Fiche tout juste créée : son nom est sélectionné pour être remplacé. */
  nameFocusId: number | null
  /** Catégorie en cours de création / modification dans la boîte de dialogue (`'new'` = création). */
  categoryDialog: number | 'new' | null
  /** Catégorie dont le questionnaire est en cours de modification. */
  questionsDialog: number | null
  errorCode: ErrorCode | null

  load: () => Promise<void>
  reset: () => void
  select: (id: number | null) => void
  setCategoryFilter: (id: number | null) => void
  setQuery: (query: string) => void
  setTrashOpen: (open: boolean) => void
  setCategoryDialog: (value: number | 'new' | null) => void
  setQuestionsDialog: (id: number | null) => void
  clearError: () => void

  createEntity: (
    categoryId: number,
    name: string,
    parentId?: number | null
  ) => Promise<number | null>
  /** Enregistre un changement de fiche ; le résumé renvoyé remplace celui de la liste. */
  updateEntity: (id: number, patch: EntityPatch) => Promise<EntitySummary | null>
  trashEntity: (id: number) => Promise<void>
  restoreEntity: (id: number) => Promise<void>
  purgeEntity: (id: number) => Promise<void>
  emptyTrash: () => Promise<void>
  createCategory: (name: string, singular: string, color: string) => Promise<number | null>
  updateCategory: (id: number, patch: CategoryPatch) => Promise<boolean>
  removeCategory: (id: number) => Promise<boolean>
  addRelation: (fromId: number, toId: number, label: string) => Promise<boolean>
  updateRelation: (id: number, label: string) => Promise<void>
  removeRelation: (id: number) => Promise<void>
  /** Remplace le résumé d'une fiche (image ajoutée ou retirée…). */
  applySummary: (summary: EntitySummary) => void
  /** Ouvre la fiche dans la section Monde. */
  openEntity: (id: number) => void
}

const EMPTY = {
  loaded: false,
  categories: [] as WorldCategory[],
  entities: [] as EntitySummary[],
  relations: [] as EntityRelation[],
  selectedId: null as number | null,
  categoryFilter: null as number | null,
  query: '',
  trashOpen: false,
  nameFocusId: null as number | null,
  categoryDialog: null as number | 'new' | null,
  questionsDialog: null as number | null,
  errorCode: null as ErrorCode | null
}

function codeOf(error: unknown): ErrorCode {
  return error instanceof AppError ? error.code : 'unknown'
}

export const useWorldStore = create<WorldState>()((set, get) => {
  /** Applique un état complet du Monde ; la sélection est conservée si la fiche existe encore. */
  const apply = (change: WorldChange, select?: boolean): void => {
    set((s) => {
      const alive = (id: number | null): boolean =>
        id !== null && change.entities.some((e) => e.id === id && !e.trashed)
      const focus = select && alive(change.focusId) ? change.focusId : null
      return {
        loaded: true,
        categories: change.categories,
        entities: change.entities,
        relations: change.relations,
        selectedId: focus ?? (alive(s.selectedId) ? s.selectedId : null),
        categoryFilter:
          s.categoryFilter !== null && change.categories.some((c) => c.id === s.categoryFilter)
            ? s.categoryFilter
            : null,
        errorCode: null
      }
    })
  }

  /**
   * Les noms des fiches alimentent le dictionnaire du correcteur (côté processus principal) :
   * l'état de la correction affiché (liste des mots) est relu quand ils ont pu changer.
   */
  const refreshDictionary = (): void => {
    void useGrammarStore.getState().load()
  }

  /** Exécute une opération qui renvoie l'état complet. */
  const run = async (
    call: () => Promise<Result<WorldChange>>,
    options: { select?: boolean; names?: boolean } = {}
  ): Promise<WorldChange | null> => {
    try {
      const change = unwrap(await call())
      apply(change, options.select)
      if (options.names) refreshDictionary()
      return change
    } catch (error) {
      set({ errorCode: codeOf(error) })
      return null
    }
  }

  return {
    ...EMPTY,

    load: async () => {
      try {
        apply(unwrap(await api().world.load()))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    reset: () => set({ ...EMPTY }),

    select: (id) => set({ selectedId: id }),
    setCategoryFilter: (categoryFilter) => set({ categoryFilter }),
    setQuery: (query) => set({ query }),
    setTrashOpen: (trashOpen) => set({ trashOpen }),
    setCategoryDialog: (categoryDialog) => set({ categoryDialog }),
    setQuestionsDialog: (questionsDialog) => set({ questionsDialog }),
    clearError: () => set({ errorCode: null }),

    createEntity: async (categoryId, name, parentId = null) => {
      await flushAll()
      const change = await run(() => api().world.createEntity({ categoryId, name, parentId }), {
        select: true,
        names: true
      })
      const id = change?.focusId ?? null
      set({ nameFocusId: id })
      return id
    },

    updateEntity: async (id, patch) => {
      try {
        const summary = unwrap(await api().world.updateEntity(id, patch))
        set((s) => ({
          entities: s.entities.map((e) => (e.id === id ? summary : e)),
          errorCode: null
        }))
        if (patch.name !== undefined || patch.aliases !== undefined) refreshDictionary()
        return summary
      } catch (error) {
        set({ errorCode: codeOf(error) })
        // Rejeter : l'enregistrement automatique doit réessayer, pas croire que c'est fait.
        throw error
      }
    },

    trashEntity: async (id) => {
      await flushAll()
      await run(() => api().world.trashEntity(id), { names: true })
    },
    restoreEntity: async (id) => {
      await run(() => api().world.restoreEntity(id), { select: true, names: true })
    },
    purgeEntity: async (id) => {
      await run(() => api().world.purgeEntity(id), { names: true })
    },
    emptyTrash: async () => {
      await run(() => api().world.emptyTrash(), { names: true })
    },

    createCategory: async (name, singular, color) => {
      const change = await run(() => api().world.createCategory({ name, singular, color }))
      return change?.focusId ?? null
    },
    updateCategory: async (id, patch) =>
      (await run(() => api().world.updateCategory(id, patch))) !== null,
    removeCategory: async (id) => (await run(() => api().world.removeCategory(id))) !== null,

    addRelation: async (fromId, toId, label) =>
      (await run(() => api().world.addRelation({ fromId, toId, label }))) !== null,
    updateRelation: async (id, label) => {
      await run(() => api().world.updateRelation(id, label))
    },
    removeRelation: async (id) => {
      await run(() => api().world.removeRelation(id))
    },

    applySummary: (summary) =>
      set((s) => ({ entities: s.entities.map((e) => (e.id === summary.id ? summary : e)) })),

    openEntity: (id) => {
      const entity = get().entities.find((e) => e.id === id)
      // Une fiche supprimée définitivement ne s'ouvre plus : on reste où l'on est.
      if (!entity) {
        set({ errorCode: 'entity-not-found' })
        return
      }
      set({ selectedId: id, trashOpen: entity.trashed, query: '', categoryFilter: null })
      useUiStore.getState().setSection('monde')
    }
  }
})
