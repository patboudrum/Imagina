import { create } from 'zustand'
import { AppError, type ErrorCode, type Result } from '@shared/errors'
import {
  RESEARCH_LIMITS,
  type FolderFilter,
  type ResearchChange,
  type ResearchCreateInput,
  type ResearchFolder,
  type ResearchImportResult,
  type ResearchItemSummary,
  type ResearchKind,
  type ResearchLink,
  type ResearchLinkKind,
  type ResearchPatch,
  type ResearchSort
} from '@shared/research'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { useUiStore } from './ui-store'

/** Résultat d'un import, affiché jusqu'à ce que l'auteur le ferme. */
export interface ImportReport {
  imported: number
  failed: number
}

export interface ResearchState {
  loaded: boolean
  folders: ResearchFolder[]
  items: ResearchItemSummary[]
  links: ResearchLink[]
  selectedId: number | null
  folderFilter: FolderFilter
  kindFilter: ResearchKind[]
  tagFilter: number | null
  query: string
  sort: ResearchSort
  trashOpen: boolean
  foldersDialog: boolean
  /** Document tout juste créé : son titre est sélectionné pour être remplacé. */
  titleFocusId: number | null
  importing: boolean
  importReport: ImportReport | null
  errorCode: ErrorCode | null

  load: () => Promise<void>
  reset: () => void
  select: (id: number | null) => void
  setFolderFilter: (folder: FolderFilter) => void
  setKindFilter: (kinds: ResearchKind[]) => void
  setTagFilter: (tagId: number | null) => void
  setQuery: (query: string) => void
  setSort: (sort: ResearchSort) => void
  setTrashOpen: (open: boolean) => void
  setFoldersDialog: (open: boolean) => void
  dismissReport: () => void
  clearError: () => void
  clearTitleFocus: () => void

  createItem: (kind: ResearchCreateInput['kind'], title: string) => Promise<number | null>
  updateItem: (id: number, patch: ResearchPatch) => Promise<ResearchItemSummary>
  setTags: (id: number, tagIds: number[]) => Promise<void>
  chooseFiles: () => Promise<void>
  importFiles: (files: File[]) => Promise<void>
  trashItem: (id: number) => Promise<void>
  restoreItem: (id: number) => Promise<void>
  purgeItem: (id: number) => Promise<void>
  emptyTrash: () => Promise<void>
  createFolder: (name: string) => Promise<boolean>
  renameFolder: (id: number, name: string) => Promise<boolean>
  deleteFolder: (id: number) => Promise<void>
  link: (itemId: number, kind: ResearchLinkKind, targetId: number) => Promise<void>
  unlink: (itemId: number, kind: ResearchLinkKind, targetId: number) => Promise<void>
  /** Ouvre le document dans la section Recherche. */
  openItem: (id: number) => void
}

const EMPTY = {
  loaded: false,
  folders: [] as ResearchFolder[],
  items: [] as ResearchItemSummary[],
  links: [] as ResearchLink[],
  selectedId: null as number | null,
  folderFilter: 'all' as FolderFilter,
  kindFilter: [] as ResearchKind[],
  tagFilter: null as number | null,
  query: '',
  sort: 'updated' as ResearchSort,
  trashOpen: false,
  foldersDialog: false,
  titleFocusId: null as number | null,
  importing: false,
  importReport: null as ImportReport | null,
  errorCode: null as ErrorCode | null
}

function codeOf(error: unknown): ErrorCode {
  return error instanceof AppError ? error.code : 'unknown'
}

export const useResearchStore = create<ResearchState>()((set, get) => {
  /** Applique un état complet ; sélection et filtres sont conservés tant qu'ils ont un sens. */
  const apply = (change: ResearchChange, select = false): void => {
    set((s) => {
      const alive = (id: number | null): boolean =>
        id !== null && change.items.some((i) => i.id === id && !i.trashed)
      const focus = select && alive(change.focusId) ? change.focusId : null
      return {
        loaded: true,
        folders: change.folders,
        items: change.items,
        links: change.links,
        selectedId: focus ?? (alive(s.selectedId) ? s.selectedId : null),
        folderFilter:
          typeof s.folderFilter === 'number' && !change.folders.some((f) => f.id === s.folderFilter)
            ? 'all'
            : s.folderFilter,
        errorCode: null
      }
    })
  }

  const run = async (
    call: () => Promise<Result<ResearchChange>>,
    select = false
  ): Promise<ResearchChange | null> => {
    try {
      const change = unwrap(await call())
      apply(change, select)
      return change
    } catch (error) {
      set({ errorCode: codeOf(error) })
      return null
    }
  }

  /** Dossier dans lequel un nouveau document est rangé : le dossier affiché, s'il y en a un. */
  const currentFolder = (): number | null => {
    const { folderFilter } = get()
    return typeof folderFilter === 'number' ? folderFilter : null
  }

  const finishImport = (
    result: ResearchImportResult,
    total: { imported: number; failed: number }
  ): void => {
    apply(result.change, true)
    total.imported += result.imported
    total.failed += result.failed
  }

  return {
    ...EMPTY,

    load: async () => {
      try {
        apply(unwrap(await api().research.load()))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    reset: () => set({ ...EMPTY }),

    select: (selectedId) => set({ selectedId }),
    setFolderFilter: (folderFilter) => set({ folderFilter }),
    setKindFilter: (kindFilter) => set({ kindFilter }),
    setTagFilter: (tagFilter) => set({ tagFilter }),
    setQuery: (query) => set({ query }),
    setSort: (sort) => set({ sort }),
    setTrashOpen: (trashOpen) => set({ trashOpen }),
    setFoldersDialog: (foldersDialog) => set({ foldersDialog }),
    dismissReport: () => set({ importReport: null }),
    clearError: () => set({ errorCode: null }),
    clearTitleFocus: () => set({ titleFocusId: null }),

    createItem: async (kind, title) => {
      await flushAll()
      const change = await run(
        () => api().research.create({ kind, title, folderId: currentFolder() }),
        true
      )
      const id = change?.focusId ?? null
      if (id !== null) {
        // Un document créé reste visible même si un filtre l'aurait caché.
        set({ titleFocusId: id, query: '', kindFilter: [], tagFilter: null })
      }
      return id
    },

    updateItem: async (id, patch) => {
      try {
        const summary = unwrap(await api().research.update(id, patch))
        set((s) => ({
          items: s.items.map((i) => (i.id === id ? summary : i)),
          errorCode: null
        }))
        return summary
      } catch (error) {
        set({ errorCode: codeOf(error) })
        // Rejeter : l'enregistrement automatique doit réessayer, pas croire que c'est fait.
        throw error
      }
    },

    setTags: async (id, tagIds) => {
      try {
        const summary = unwrap(await api().research.setTags(id, tagIds))
        set((s) => ({ items: s.items.map((i) => (i.id === id ? summary : i)), errorCode: null }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    chooseFiles: async () => {
      if (get().importing) return
      await flushAll()
      set({ importing: true, importReport: null })
      try {
        const result = unwrap(await api().research.chooseFiles(currentFolder()))
        if (result) {
          apply(result.change, true)
          set({ importReport: { imported: result.imported, failed: result.failed } })
        }
      } catch (error) {
        set({ errorCode: codeOf(error) })
        void get().load()
      } finally {
        set({ importing: false })
      }
    },

    importFiles: async (files) => {
      if (get().importing || files.length === 0) return
      await flushAll()
      set({ importing: true, importReport: null })
      const total = { imported: 0, failed: 0 }
      try {
        // Un fichier à la fois : le contenu transite en mémoire, pas plusieurs centaines de Mo d'un coup.
        for (const file of files) {
          if (file.size === 0 || file.size > RESEARCH_LIMITS.fileBytes) {
            total.failed++
            continue
          }
          let data: Uint8Array
          try {
            data = new Uint8Array(await file.arrayBuffer())
          } catch {
            total.failed++
            continue
          }
          finishImport(
            unwrap(await api().research.importFiles([{ name: file.name, data }], currentFolder())),
            total
          )
        }
      } catch (error) {
        set({ errorCode: codeOf(error) })
        // Les fichiers déjà importés avant l'erreur (capacité atteinte…) sont en base : on les relit.
        void get().load()
      } finally {
        set({ importing: false, importReport: total })
      }
    },

    trashItem: async (id) => {
      await flushAll()
      await run(() => api().research.trash(id))
    },
    restoreItem: async (id) => {
      await run(() => api().research.restore(id), true)
    },
    purgeItem: async (id) => {
      await run(() => api().research.purge(id))
    },
    emptyTrash: async () => {
      await run(() => api().research.emptyTrash())
    },

    createFolder: async (name) => {
      const change = await run(() => api().research.createFolder(name))
      return change !== null
    },
    renameFolder: async (id, name) =>
      (await run(() => api().research.renameFolder(id, name))) !== null,
    deleteFolder: async (id) => {
      await run(() => api().research.deleteFolder(id))
    },

    link: async (itemId, kind, targetId) => {
      await run(() => api().research.link({ itemId, kind, targetId }))
    },
    unlink: async (itemId, kind, targetId) => {
      await run(() => api().research.unlink({ itemId, kind, targetId }))
    },

    openItem: (id) => {
      const item = get().items.find((i) => i.id === id)
      if (!item) {
        set({ errorCode: 'research-not-found' })
        return
      }
      set({
        selectedId: id,
        trashOpen: item.trashed,
        query: '',
        kindFilter: [],
        tagFilter: null,
        folderFilter: 'all'
      })
      useUiStore.getState().setSection('recherche')
    }
  }
})
