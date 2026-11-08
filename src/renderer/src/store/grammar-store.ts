import { create } from 'zustand'
import { AppError } from '@shared/errors'
import type { GrammarIssue, GrammarState } from '@shared/grammar'
import { requestGrammarRecheck } from '@renderer/features/editor/editor-bridge'
import { occurrenceKey, type LocatedIssue } from '@renderer/features/editor/grammar-blocks'
import { api, unwrap } from '@renderer/lib/api'
import { useEditorSettings } from './editor-settings-store'

export interface GrammarStoreState {
  /** État de la correction pour le projet ouvert (null tant qu'il n'est pas chargé). */
  state: GrammarState | null
  /** Le moteur n'a pas répondu à la dernière vérification. */
  unavailable: boolean
  /** Remarques de la scène affichée (publiées par l'éditeur). */
  sceneIssues: LocatedIssue[]
  /** Remarques que l'auteur a écartées « cette fois » (jusqu'à la fermeture du projet). */
  ignoredOccurrences: ReadonlySet<string>
  /** Code de la dernière erreur d'une action (dictionnaire, règles…), pour affichage. */
  errorCode: string | null
  dialogOpen: boolean

  load: () => Promise<void>
  reset: () => void
  setEpoch: (epoch: number) => void
  setUnavailable: (unavailable: boolean) => void
  setSceneIssues: (issues: LocatedIssue[]) => void
  setDialogOpen: (open: boolean) => void
  isActive: () => boolean
  isIgnored: (issue: GrammarIssue) => boolean
  ignoreOccurrence: (issue: GrammarIssue) => void

  setProjectEnabled: (enabled: boolean) => Promise<void>
  setGlobalEnabled: (enabled: boolean) => void
  addWord: (word: string) => Promise<boolean>
  removeWord: (id: number) => Promise<void>
  ignoreRule: (ruleId: string) => Promise<void>
  reactivateRule: (ruleId: string) => Promise<void>
  setOptions: (options: Record<string, boolean>) => Promise<void>
}

function codeOf(error: unknown): string {
  return error instanceof AppError ? error.code : 'unknown'
}

/**
 * État de la correction française côté interface. Les actions qui modifient le dictionnaire,
 * les règles ou les catégories relancent la vérification de la scène ouverte.
 */
export const useGrammarStore = create<GrammarStoreState>()((set, get) => {
  /** Applique une action qui renvoie le nouvel état, puis relance la vérification. */
  const mutate = async (call: () => Promise<GrammarState>): Promise<boolean> => {
    try {
      set({ state: await call(), errorCode: null })
      requestGrammarRecheck()
      return true
    } catch (error) {
      set({ errorCode: codeOf(error) })
      return false
    }
  }

  return {
    state: null,
    unavailable: false,
    sceneIssues: [],
    ignoredOccurrences: new Set(),
    errorCode: null,
    dialogOpen: false,

    load: async () => {
      try {
        set({ state: unwrap(await api().grammar.state()), errorCode: null })
      } catch (error) {
        set({ state: null, errorCode: codeOf(error) })
      }
      requestGrammarRecheck()
    },

    reset: () =>
      set({
        state: null,
        unavailable: false,
        sceneIssues: [],
        ignoredOccurrences: new Set(),
        errorCode: null,
        dialogOpen: false
      }),

    setEpoch: (epoch) =>
      set((s) => (s.state && epoch > s.state.epoch ? { state: { ...s.state, epoch } } : s)),
    setUnavailable: (unavailable) =>
      set((s) => (s.unavailable === unavailable ? s : { unavailable })),
    setSceneIssues: (sceneIssues) => set({ sceneIssues }),
    setDialogOpen: (dialogOpen) => set({ dialogOpen }),

    isActive: () => {
      const { state } = get()
      return useEditorSettings.getState().grammarEnabled && state !== null && state.projectEnabled
    },

    isIgnored: (issue) => get().ignoredOccurrences.has(occurrenceKey(issue)),

    ignoreOccurrence: (issue) => {
      set((s) => ({ ignoredOccurrences: new Set(s.ignoredOccurrences).add(occurrenceKey(issue)) }))
      requestGrammarRecheck()
    },

    setProjectEnabled: async (enabled) => {
      await mutate(async () => unwrap(await api().grammar.setEnabled(enabled)))
    },

    setGlobalEnabled: (enabled) => {
      useEditorSettings.getState().update({ grammarEnabled: enabled })
      requestGrammarRecheck()
    },

    addWord: (word) => mutate(async () => unwrap(await api().grammar.addWord(word))),
    removeWord: async (id) => {
      await mutate(async () => unwrap(await api().grammar.removeWord(id)))
    },
    ignoreRule: async (ruleId) => {
      await mutate(async () => unwrap(await api().grammar.ignoreRule(ruleId)))
    },
    reactivateRule: async (ruleId) => {
      await mutate(async () => unwrap(await api().grammar.reactivateRule(ruleId)))
    },
    setOptions: async (options) => {
      await mutate(async () => unwrap(await api().grammar.setOptions(options)))
    }
  }
})
