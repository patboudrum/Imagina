import { create } from 'zustand'
import { AppError, isErrorCode, type ErrorCode, type Result } from '@shared/errors'
import type {
  NewProjectInput,
  NodeKind,
  NodeSummary,
  OpenedProject,
  RecentProject,
  SaveContentResult
} from '@shared/project'
import i18n from '@renderer/i18n'
import { api, unwrap } from '@renderer/lib/api'
import type { SaveStatus } from '@renderer/lib/autosave'
import { flushAll } from '@renderer/lib/flush-registry'
import { useUiStore } from './ui-store'

export interface ProjectState {
  /** Projet ouvert (métadonnées, statuts, récupération) ; null à l'accueil. */
  project: OpenedProject | null
  nodes: NodeSummary[]
  projectWordCount: number
  selectedNodeId: number | null
  saveStatus: SaveStatus
  recent: RecentProject[]
  busy: boolean
  errorCode: ErrorCode | null
  /** Clé i18n d'un message d'information bref (« Sauvegarde créée »…). */
  noticeKey: string | null
  recoveryDismissed: boolean

  loadRecent: () => Promise<void>
  createProject: (input: NewProjectInput) => Promise<boolean>
  openProject: (path?: string) => Promise<boolean>
  closeProject: () => Promise<void>
  restoreSession: () => Promise<void>
  forgetRecent: (path: string) => Promise<void>
  createNode: (kind: NodeKind) => Promise<void>
  renameNode: (id: number, title: string) => Promise<void>
  selectNode: (id: number | null) => void
  applySaved: (result: SaveContentResult) => void
  setSaveStatus: (status: SaveStatus) => void
  createBackup: () => Promise<void>
  dismissRecovery: () => void
  clearError: () => void
}

const EMPTY = {
  project: null,
  nodes: [] as NodeSummary[],
  projectWordCount: 0,
  selectedNodeId: null,
  saveStatus: 'idle' as SaveStatus,
  recoveryDismissed: false
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined

function codeOf(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code
  const code = (error as { code?: unknown } | null)?.code
  return isErrorCode(code) ? code : 'unknown'
}

export const useProjectStore = create<ProjectState>()((set, get) => {
  const showNotice = (key: string): void => {
    clearTimeout(noticeTimer)
    set({ noticeKey: key })
    noticeTimer = setTimeout(() => set({ noticeKey: null }), 4000)
  }

  const applyOpened = (opened: OpenedProject): void => {
    set({
      project: opened,
      nodes: opened.nodes,
      projectWordCount: opened.projectWordCount,
      selectedNodeId: null,
      saveStatus: 'idle',
      recoveryDismissed: false,
      errorCode: null
    })
    useUiStore.getState().enterWorkspace()
  }

  /** Exécute une ouverture/création ; retourne vrai si un projet est maintenant ouvert. */
  const runOpen = async (call: () => Promise<Result<OpenedProject | null>>): Promise<boolean> => {
    set({ busy: true, errorCode: null })
    try {
      await flushAll()
      const opened = unwrap(await call())
      if (opened === null) return false // annulé par l'utilisateur
      applyOpened(opened)
      return true
    } catch (error) {
      set({ errorCode: codeOf(error) })
      return false
    } finally {
      set({ busy: false })
    }
  }

  return {
    ...EMPTY,
    recent: [],
    busy: false,
    errorCode: null,
    noticeKey: null,

    loadRecent: async () => {
      try {
        set({ recent: await api().projects.listRecent() })
      } catch {
        set({ recent: [] })
      }
    },

    createProject: (input) => runOpen(() => api().projects.create(input)),

    openProject: async (path) => {
      const opened = await runOpen(() => api().projects.open(path))
      if (!opened) await get().loadRecent()
      return opened
    },

    closeProject: async () => {
      try {
        await flushAll()
        unwrap(await api().projects.close())
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
      set({ ...EMPTY })
      useUiStore.getState().closeProject()
      await get().loadRecent()
    },

    // Après un rechargement de l'interface (développement), on retrouve le projet déjà ouvert.
    restoreSession: async () => {
      try {
        const current = unwrap(await api().projects.current())
        if (current) applyOpened(current)
      } catch {
        /* pas de projet ouvert */
      }
    },

    forgetRecent: async (path) => {
      try {
        await api().projects.forgetRecent(path)
      } finally {
        await get().loadRecent()
      }
    },

    createNode: async (kind) => {
      const { nodes, selectedNodeId } = get()
      const selected = nodes.find((n) => n.id === selectedNodeId)
      let parentId: number | null = null
      if (kind === 'scene' && selected) {
        // Une scène est ajoutée dans le chapitre sélectionné (ou celui de la scène sélectionnée).
        parentId = selected.kind === 'chapter' ? selected.id : selected.parentId
        const parent = nodes.find((n) => n.id === parentId)
        if (parent && parent.kind !== 'chapter') parentId = null
      }
      const count = nodes.filter((n) => n.kind === kind && !n.trashed).length + 1
      const title = i18n.t(kind === 'chapter' ? 'outline.defaultChapter' : 'outline.defaultScene', {
        n: count
      })
      try {
        const node = unwrap(await api().nodes.create({ kind, parentId, title }))
        set((s) => ({ nodes: [...s.nodes, node], selectedNodeId: node.id }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    renameNode: async (id, title) => {
      try {
        const node = unwrap(await api().nodes.rename(id, title))
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? node : n)) }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    selectNode: (id) => set({ selectedNodeId: id }),

    applySaved: (result) =>
      set((s) => {
        const nodes = s.nodes.map((n) =>
          n.id === result.nodeId
            ? { ...n, wordCount: result.wordCount, charCount: result.charCount }
            : n
        )
        return { nodes, projectWordCount: result.projectWordCount }
      }),

    setSaveStatus: (saveStatus) => set({ saveStatus }),

    createBackup: async () => {
      try {
        await flushAll()
        unwrap(await api().backups.create())
        showNotice('notices.backupCreated')
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    dismissRecovery: () => set({ recoveryDismissed: true }),
    clearError: () => set({ errorCode: null })
  }
})
