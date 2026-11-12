import { create } from 'zustand'
import { AppError, isErrorCode, type ErrorCode, type Result } from '@shared/errors'
import { resolveStep, resolveDrop, type DropZone, type MoveDirection } from '@shared/outline-ops'
import type {
  NewProjectInput,
  NodeKind,
  NodeMetaPatch,
  NodeSummary,
  OpenedProject,
  PlanChange,
  ProjectStatus,
  ProjectTag,
  RecentProject,
  SaveContentResult,
  StatusChange,
  TagChange
} from '@shared/project'
import type { LabelInput, SplitSceneInput } from '@shared/ipc'
import i18n from '@renderer/i18n'
import { api, unwrap } from '@renderer/lib/api'
import type { SaveStatus } from '@renderer/lib/autosave'
import { flushAll } from '@renderer/lib/flush-registry'
import { neighborAfterRemoval, nextDefaultTitle, resolveCreateTarget } from '@renderer/lib/outline'
import { useCartableStore } from './cartable-store'
import { useGrammarStore } from './grammar-store'
import { useReferenceStore } from './reference-store'
import { useResearchStore } from './research-store'
import { useWorldStore } from './world-store'
import { useUiStore } from './ui-store'

export interface ProjectState {
  /** Projet ouvert (métadonnées, statuts, récupération) ; null à l'accueil. */
  project: OpenedProject | null
  nodes: NodeSummary[]
  statuses: ProjectStatus[]
  tags: ProjectTag[]
  /**
   * Incrémenté quand le texte d'une scène change sans passer par l'éditeur (restauration d'un
   * instantané, fusion, scission) : l'éditeur ouvert se recharge depuis la base.
   */
  editorRevision: number
  projectWordCount: number
  /** Total de mots du projet à l'ouverture : sert à mesurer la session d'écriture en cours. */
  sessionStartWords: number
  /** Objectif de mots par jour (null = aucun). */
  dailyGoal: number | null
  /** Mots nets écrits aujourd'hui, selon le dernier enregistrement. */
  todayWords: number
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
  /** Restaure une archive ZIP dans un nouveau dossier et l'ouvre ; faux si annulé ou en échec. */
  restoreArchive: () => Promise<boolean>
  closeProject: () => Promise<void>
  restoreSession: () => Promise<void>
  forgetRecent: (path: string) => Promise<void>
  createNode: (kind: NodeKind) => Promise<void>
  renameNode: (id: number, title: string) => Promise<void>
  updateNodeMeta: (id: number, patch: NodeMetaPatch) => Promise<void>
  setNodeTags: (id: number, tagIds: number[]) => Promise<void>
  moveNode: (id: number, parentId: number | null, index: number) => Promise<void>
  dropNode: (dragId: number, targetId: number, zone: DropZone) => Promise<void>
  stepNode: (id: number, direction: MoveDirection) => Promise<void>
  duplicateNode: (id: number) => Promise<void>
  trashNode: (id: number) => Promise<void>
  restoreNode: (id: number) => Promise<void>
  purgeNode: (id: number) => Promise<void>
  emptyTrash: () => Promise<void>
  mergeWithNext: (id: number) => Promise<void>
  splitScene: (input: SplitSceneInput) => Promise<void>
  createStatus: (input: LabelInput) => Promise<void>
  updateStatus: (id: number, patch: Partial<LabelInput>) => Promise<void>
  removeStatus: (id: number) => Promise<void>
  reorderStatuses: (ids: number[]) => Promise<void>
  createTag: (input: LabelInput) => Promise<void>
  updateTag: (id: number, patch: Partial<LabelInput>) => Promise<void>
  removeTag: (id: number) => Promise<void>
  /** Remet le texte d'un instantané dans sa scène (l'éditeur se recharge). */
  restoreSnapshot: (snapshotId: number) => Promise<boolean>
  setNodeWordGoal: (id: number, goal: number | null) => Promise<void>
  setProjectWordGoal: (goal: number | null) => Promise<void>
  setDailyGoal: (goal: number | null) => Promise<void>
  selectNode: (id: number | null) => void
  /** Applique un plan modifié hors de l'éditeur (remplacement global) : l'éditeur se recharge. */
  applyPlanChange: (change: PlanChange) => void
  applySaved: (result: SaveContentResult) => void
  setSaveStatus: (status: SaveStatus) => void
  createBackup: () => Promise<void>
  dismissRecovery: () => void
  showNotice: (key: string) => void
  clearError: () => void
}

const EMPTY = {
  project: null,
  nodes: [] as NodeSummary[],
  statuses: [] as ProjectStatus[],
  tags: [] as ProjectTag[],
  editorRevision: 0,
  projectWordCount: 0,
  sessionStartWords: 0,
  dailyGoal: null as number | null,
  todayWords: 0,
  selectedNodeId: null,
  saveStatus: 'idle' as SaveStatus,
  recoveryDismissed: false
}

/** Vrai si `id` est `ancestorId` ou se trouve dessous. */
function isInside(nodes: readonly NodeSummary[], id: number | null, ancestorId: number): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  let current = id
  const seen = new Set<number>()
  while (current !== null && !seen.has(current)) {
    if (current === ancestorId) return true
    seen.add(current)
    current = byId.get(current)?.parentId ?? null
  }
  return false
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
    useCartableStore.getState().resetForProject()
    set({
      project: opened,
      nodes: opened.nodes,
      statuses: opened.statuses,
      tags: opened.tags,
      editorRevision: 0,
      projectWordCount: opened.projectWordCount,
      sessionStartWords: opened.projectWordCount,
      dailyGoal: opened.dailyGoal,
      todayWords: opened.todayWords,
      selectedNodeId: null,
      saveStatus: 'idle',
      recoveryDismissed: false,
      errorCode: null
    })
    useUiStore.getState().enterWorkspace()
    // Dictionnaire, règles et réglages de correction du projet (asynchrone : n'attend rien).
    useGrammarStore.getState().reset()
    void useGrammarStore.getState().load()
    // Fiches du Monde (mentions @, panneau des scènes) : chargées en arrière-plan.
    useWorldStore.getState().reset()
    void useWorldStore.getState().load()
    // Documents de recherche (liste légère, panneau de référence) : chargés en arrière-plan.
    useResearchStore.getState().reset()
    useReferenceStore.getState().reset()
    void useResearchStore.getState().load()
  }

  /**
   * Exécute une opération qui renvoie le plan complet et l'applique. `flush` écrit d'abord le
   * texte en attente (l'opération lit le texte enregistré) ; `select` force la sélection.
   */
  const runPlan = async (
    call: () => Promise<Result<PlanChange>>,
    options: { flush?: boolean; select?: number | null; notice?: string } = {}
  ): Promise<void> => {
    try {
      if (options.flush) await flushAll()
      const change = unwrap(await call())
      set((s) => {
        const focus = options.select !== undefined ? options.select : change.focusId
        const stillThere = (id: number | null): boolean =>
          id !== null && change.nodes.some((n) => n.id === id && !n.trashed)
        return {
          nodes: change.nodes,
          projectWordCount: change.projectWordCount,
          selectedNodeId: stillThere(focus)
            ? focus
            : stillThere(s.selectedNodeId)
              ? s.selectedNodeId
              : null,
          editorRevision: change.contentChanged ? s.editorRevision + 1 : s.editorRevision
        }
      })
      if (options.notice) showNotice(options.notice)
    } catch (error) {
      set({ errorCode: codeOf(error) })
    }
  }

  const runStatus = async (call: () => Promise<Result<StatusChange>>): Promise<void> => {
    try {
      const change = unwrap(await call())
      set({ statuses: change.statuses, nodes: change.nodes })
    } catch (error) {
      set({ errorCode: codeOf(error) })
    }
  }

  const runTag = async (call: () => Promise<Result<TagChange>>): Promise<void> => {
    try {
      const change = unwrap(await call())
      set({ tags: change.tags, nodes: change.nodes })
      // Une étiquette supprimée disparaît aussi des documents de recherche.
      if (useResearchStore.getState().loaded) void useResearchStore.getState().load()
    } catch (error) {
      set({ errorCode: codeOf(error) })
    }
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

    restoreArchive: async () => {
      const opened = await runOpen(() => api().projects.restoreArchive())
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
      useCartableStore.getState().resetForProject()
      useGrammarStore.getState().reset()
      useWorldStore.getState().reset()
      useResearchStore.getState().reset()
      useReferenceStore.getState().reset()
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
      const target = resolveCreateTarget(nodes, selectedNodeId, kind)
      const title = nextDefaultTitle(nodes, kind, target.parentId, (n) =>
        i18n.t(`outline.default.${kind}`, { n })
      )
      if (target.parentId !== null) useCartableStore.getState().expand(target.parentId)
      await runPlan(() => api().nodes.create({ kind, title, ...target }))
    },

    renameNode: async (id, title) => {
      try {
        const node = unwrap(await api().nodes.rename(id, title))
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? node : n)) }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    updateNodeMeta: async (id, patch) => {
      try {
        const node = unwrap(await api().nodes.updateMeta(id, patch))
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? node : n)) }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
        throw error
      }
    },

    setNodeTags: async (id, tagIds) => {
      try {
        const node = unwrap(await api().nodes.setTags(id, tagIds))
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? node : n)) }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    moveNode: async (id, parentId, index) => {
      await runPlan(() => api().nodes.move({ id, parentId, index }))
    },

    dropNode: async (dragId, targetId, zone) => {
      const destination = resolveDrop(get().nodes, dragId, targetId, zone)
      if (!destination) return
      if (destination.parentId !== null) useCartableStore.getState().expand(destination.parentId)
      await get().moveNode(dragId, destination.parentId, destination.index)
    },

    stepNode: async (id, direction) => {
      const destination = resolveStep(get().nodes, id, direction)
      if (!destination) return
      if (destination.parentId !== null) useCartableStore.getState().expand(destination.parentId)
      await get().moveNode(id, destination.parentId, destination.index)
    },

    duplicateNode: async (id) => {
      const node = get().nodes.find((n) => n.id === id)
      if (!node) return
      const title = i18n.t('outline.copyTitle', { title: node.title || i18n.t('outline.untitled') })
      await runPlan(() => api().nodes.duplicate(id, title), { flush: true })
    },

    trashNode: async (id) => {
      const next = neighborAfterRemoval(get().nodes, id)
      const selectedWasInside = isInside(get().nodes, get().selectedNodeId, id)
      await runPlan(() => api().nodes.trash(id), {
        flush: true,
        select: selectedWasInside ? next : undefined,
        notice: 'notices.trashed'
      })
    },

    restoreNode: async (id) => {
      await runPlan(() => api().nodes.restore(id), { notice: 'notices.restored' })
    },

    purgeNode: async (id) => {
      await runPlan(() => api().nodes.purge(id), { notice: 'notices.purged' })
    },

    emptyTrash: async () => {
      await runPlan(() => api().nodes.emptyTrash(), { notice: 'notices.trashEmptied' })
    },

    mergeWithNext: async (id) => {
      await runPlan(() => api().nodes.merge(id), { flush: true, notice: 'notices.merged' })
    },

    splitScene: async (input) => {
      await runPlan(() => api().nodes.split(input), { flush: false, notice: 'notices.split' })
    },

    createStatus: (input) => runStatus(() => api().statuses.create(input)),
    updateStatus: (id, patch) => runStatus(() => api().statuses.update(id, patch)),
    removeStatus: (id) => runStatus(() => api().statuses.remove(id)),
    reorderStatuses: (ids) => runStatus(() => api().statuses.reorder(ids)),
    createTag: (input) => runTag(() => api().tags.create(input)),
    updateTag: (id, patch) => runTag(() => api().tags.update(id, patch)),
    removeTag: (id) => runTag(() => api().tags.remove(id)),

    restoreSnapshot: async (snapshotId) => {
      try {
        await flushAll()
        const result = unwrap(await api().snapshots.restore(snapshotId))
        get().applySaved(result)
        set((s) => ({ editorRevision: s.editorRevision + 1 }))
        showNotice('notices.snapshotRestored')
        return true
      } catch (error) {
        set({ errorCode: codeOf(error) })
        return false
      }
    },

    setNodeWordGoal: async (id, goal) => {
      try {
        const node = unwrap(await api().nodes.setWordGoal(id, goal))
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? node : n)) }))
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    setProjectWordGoal: async (goal) => {
      try {
        const wordGoal = unwrap(await api().projects.setWordGoal(goal))
        set((s) =>
          s.project ? { project: { ...s.project, meta: { ...s.project.meta, wordGoal } } } : s
        )
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    setDailyGoal: async (goal) => {
      try {
        set({ dailyGoal: unwrap(await api().projects.setDailyGoal(goal)) })
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    selectNode: (id) => set({ selectedNodeId: id }),

    applyPlanChange: (change) =>
      set((s) => ({
        nodes: change.nodes,
        projectWordCount: change.projectWordCount,
        selectedNodeId:
          s.selectedNodeId !== null &&
          change.nodes.some((n) => n.id === s.selectedNodeId && !n.trashed)
            ? s.selectedNodeId
            : null,
        editorRevision: change.contentChanged ? s.editorRevision + 1 : s.editorRevision
      })),

    applySaved: (result) =>
      set((s) => {
        const nodes = s.nodes.map((n) =>
          n.id === result.nodeId
            ? { ...n, wordCount: result.wordCount, charCount: result.charCount }
            : n
        )
        return {
          nodes,
          projectWordCount: result.projectWordCount,
          todayWords: result.todayWords
        }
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
    showNotice,
    clearError: () => set({ errorCode: null })
  }
})
