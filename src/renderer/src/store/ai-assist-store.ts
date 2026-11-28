import { create } from 'zustand'
import { AI_LIMITS, type AiAssistTask, type AiStreamEvent } from '@shared/ai'
import { AppError } from '@shared/errors'
import {
  applyProposal,
  readTarget,
  type AiTarget,
  type ApplyMode
} from '@renderer/features/ai/ai-apply'
import { getCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { api, unwrap } from '@renderer/lib/api'
import { useAiStore } from './ai-store'
import { useProjectStore } from './project-store'
import { useSettingsStore } from './settings-store'
import { useUiStore } from './ui-store'

/**
 * Aide à l'écriture dans l'éditeur (phase 13b, ADR-023) : reformuler la sélection, aider à décrire.
 *
 * Principes : le texte envoyé est celui que l'auteur voit dans la fenêtre avant d'appuyer sur
 * « Proposer » ; la proposition n'est JAMAIS appliquée sans un geste de l'auteur ; une réponse
 * interrompue ou en erreur ne peut pas être appliquée.
 */
export type AssistPhase = 'compose' | 'streaming' | 'done' | 'error'

export interface AiAssistState {
  open: boolean
  task: AiAssistTask
  /** Ce qui sera remplacé ou complété dans le document. */
  target: AiTarget | null
  /** Texte envoyé à l'assistant (modifiable pour « décrire »). */
  source: string
  instruction: string
  phase: AssistPhase
  proposal: string
  /** Code d'erreur d'une réponse (`ai-…`) ou `too-long` / `empty` / `stale` (propres à cette fenêtre). */
  errorCode: string | null

  /** Ouvre la fenêtre pour la sélection actuelle de l'éditeur ; renvoie faux si ce n'est pas possible. */
  openFor: (task: AiAssistTask) => boolean
  setSource: (text: string) => void
  setInstruction: (text: string) => void
  propose: () => Promise<void>
  cancel: () => Promise<void>
  close: () => void
  /** Applique la proposition terminée dans l'éditeur (un seul « Annuler » la défait). */
  apply: (mode: ApplyMode) => boolean
  reset: () => void
}

let stopListening: (() => void) | null = null
let activeRequest: string | null = null
let counter = 0

const codeOf = (error: unknown): string => (error instanceof AppError ? error.code : 'unknown')

function newRequestId(): string {
  counter += 1
  return `a${Date.now().toString(36)}_${counter}`
}

const INITIAL = {
  open: false,
  task: 'rephrase' as AiAssistTask,
  target: null,
  source: '',
  instruction: '',
  phase: 'compose' as AssistPhase,
  proposal: '',
  errorCode: null
}

export const useAiAssistStore = create<AiAssistState>()((set, get) => {
  const stop = (): void => {
    stopListening?.()
    stopListening = null
    activeRequest = null
  }

  const onEvent = (event: AiStreamEvent): void => {
    if (event.requestId !== activeRequest) return
    if (event.type === 'delta') {
      set((s) => ({ proposal: s.proposal + event.text }))
      return
    }
    if (event.type === 'error') {
      set({ phase: 'error', errorCode: event.code })
    } else if (get().proposal.trim() === '') {
      set({ phase: 'error', errorCode: 'empty' })
    } else {
      set({ phase: 'done', errorCode: null })
    }
    stop()
  }

  return {
    ...INITIAL,

    openFor: (task) => {
      // Déjà ouverte (raccourci pressé deux fois) : on ne perd pas la proposition en cours.
      if (get().open) return true
      const ai = useAiStore.getState()
      if (!ai.isAvailable()) {
        // Pas encore prête : on mène l'auteur à la page de réglage.
        useSettingsStore.getState().setCategory('ai')
        useUiStore.getState().setSection('parametres')
        return false
      }
      const editor = getCurrentEditor()
      if (!editor) {
        useProjectStore.getState().showNotice('notices.aiNoScene')
        return false
      }
      const target = readTarget(editor)
      if (task === 'rephrase' && target.text === '') {
        useProjectStore.getState().showNotice('notices.aiSelectText')
        return false
      }
      // Une seule réponse à la fois : la conversation libre s'efface devant cette fenêtre.
      void ai.cancel()
      ai.closeDialog()
      stop()
      set({
        ...INITIAL,
        open: true,
        task,
        target,
        source: target.text
      })
      return true
    },

    setSource: (text) => set({ source: text }),
    setInstruction: (text) => set({ instruction: text }),

    propose: async () => {
      const { task, source, instruction, phase } = get()
      if (phase === 'streaming' || !useAiStore.getState().isAvailable()) return
      if (source.trim() === '') {
        set({ phase: 'error', errorCode: 'empty-source' })
        return
      }
      if (source.length > AI_LIMITS.assistTextLength) {
        set({ phase: 'error', errorCode: 'too-long' })
        return
      }
      const requestId = newRequestId()
      stop()
      activeRequest = requestId
      stopListening = api().ai.onStream(onEvent)
      set({ phase: 'streaming', proposal: '', errorCode: null })
      try {
        unwrap(await api().ai.assist({ requestId, task, text: source, instruction }))
      } catch (error) {
        stop()
        set({ phase: 'error', proposal: '', errorCode: codeOf(error) })
      }
    },

    cancel: async () => {
      const requestId = activeRequest
      if (requestId === null) return
      stop()
      // Une réponse coupée n'est pas une proposition : on la jette.
      set({ phase: 'compose', proposal: '', errorCode: null })
      try {
        await api().ai.cancel(requestId)
      } catch {
        /* l'interface n'attend plus rien */
      }
    },

    close: () => {
      void get().cancel()
      stop()
      set({ ...INITIAL })
    },

    apply: (mode) => {
      const { target, proposal, phase } = get()
      const editor = getCurrentEditor()
      if (!target || phase !== 'done' || !editor) return false
      const result = applyProposal(editor, target, proposal, mode)
      if (result !== 'ok') {
        set({ errorCode: result === 'empty' ? 'empty' : 'stale' })
        return false
      }
      get().close()
      editor.commands.focus()
      useProjectStore.getState().showNotice('notices.aiApplied')
      return true
    },

    reset: () => {
      void get().cancel()
      stop()
      set({ ...INITIAL })
    }
  }
})
