import { create } from 'zustand'
import {
  OPENROUTER_HOST,
  type AiModelInfo,
  type AiSettings,
  type AiState,
  type AiStreamEvent
} from '@shared/ai'
import { AppError } from '@shared/errors'
import { api, unwrap } from '@renderer/lib/api'

export interface ChatEntry {
  role: 'user' | 'assistant'
  content: string
  /** Réponse interrompue par l'auteur ou par une erreur. */
  interrupted?: boolean
}

export interface AiStoreState {
  /** Réglages, clé, interrupteur du projet ; null avant le chargement. */
  state: AiState | null
  models: AiModelInfo[]
  modelsStatus: 'idle' | 'loading' | 'ok' | 'error'
  /** Code de la dernière erreur d'une action de réglage ou de chargement des modèles. */
  errorCode: string | null

  dialogOpen: boolean
  messages: ChatEntry[]
  streaming: boolean
  chatErrorCode: string | null

  load: () => Promise<void>
  reset: () => void
  updateSettings: (patch: Partial<AiSettings>) => Promise<boolean>
  setKey: (key: string) => Promise<boolean>
  clearKey: () => Promise<void>
  setProjectEnabled: (enabled: boolean) => Promise<void>
  loadModels: () => Promise<void>
  /** L'IA est prête à répondre dans ce projet. */
  isAvailable: () => boolean
  /** Nom du serveur distant qui recevrait les messages, ou null si le fournisseur est local. */
  remoteHost: () => string | null

  openDialog: () => void
  closeDialog: () => void
  send: (text: string) => Promise<void>
  cancel: () => Promise<void>
  clearChat: () => void
}

const codeOf = (error: unknown): string => (error instanceof AppError ? error.code : 'unknown')

let stopListening: (() => void) | null = null
let activeRequest: string | null = null
let counter = 0

function newRequestId(): string {
  counter += 1
  return `r${Date.now().toString(36)}_${counter}`
}

/** État de l'assistant IA côté interface. Le contenu de la clé d'API n'y passe que dans un sens (saisie → processus principal). */
export const useAiStore = create<AiStoreState>()((set, get) => {
  const stop = (): void => {
    stopListening?.()
    stopListening = null
    activeRequest = null
  }

  const onEvent = (event: AiStreamEvent): void => {
    if (event.requestId !== activeRequest) return
    if (event.type === 'delta') {
      set((s) => {
        const messages = [...s.messages]
        const last = messages[messages.length - 1]
        if (last?.role === 'assistant') {
          messages[messages.length - 1] = { ...last, content: last.content + event.text }
        }
        return { messages }
      })
      return
    }
    if (event.type === 'error') {
      set((s) => {
        const messages = [...s.messages]
        const last = messages[messages.length - 1]
        if (last?.role === 'assistant') {
          // Une réponse sans texte n'a pas lieu d'être affichée ; sinon on la garde, marquée.
          if (last.content === '') messages.pop()
          else messages[messages.length - 1] = { ...last, interrupted: true }
        }
        return { messages, streaming: false, chatErrorCode: event.code }
      })
    } else {
      set({ streaming: false })
    }
    stop()
  }

  return {
    state: null,
    models: [],
    modelsStatus: 'idle',
    errorCode: null,
    dialogOpen: false,
    messages: [],
    streaming: false,
    chatErrorCode: null,

    load: async () => {
      try {
        set({ state: unwrap(await api().ai.state()), errorCode: null })
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    reset: () => {
      void get().cancel()
      stop()
      set({
        state: null,
        models: [],
        modelsStatus: 'idle',
        errorCode: null,
        dialogOpen: false,
        messages: [],
        streaming: false,
        chatErrorCode: null
      })
    },

    updateSettings: async (patch) => {
      try {
        const next = unwrap(await api().ai.updateSettings(patch))
        const destinationChanged =
          next.settings.provider !== get().state?.settings.provider ||
          next.settings.ollamaUrl !== get().state?.settings.ollamaUrl
        set({
          state: next,
          errorCode: null,
          ...(destinationChanged ? { models: [], modelsStatus: 'idle' as const } : {}),
          ...(!next.settings.enabled ? { streaming: false } : {})
        })
        return true
      } catch (error) {
        set({ errorCode: codeOf(error) })
        return false
      }
    },

    setKey: async (key) => {
      try {
        set({ state: unwrap(await api().ai.setKey(key)), errorCode: null })
        return true
      } catch (error) {
        set({ errorCode: codeOf(error) })
        return false
      }
    },

    clearKey: async () => {
      try {
        set({ state: unwrap(await api().ai.clearKey()), errorCode: null })
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    setProjectEnabled: async (enabled) => {
      try {
        set({ state: unwrap(await api().ai.setProjectEnabled(enabled)), errorCode: null })
        if (!enabled) set({ streaming: false })
      } catch (error) {
        set({ errorCode: codeOf(error) })
      }
    },

    loadModels: async () => {
      set({ modelsStatus: 'loading', errorCode: null })
      try {
        set({ models: unwrap(await api().ai.models()), modelsStatus: 'ok' })
      } catch (error) {
        set({ models: [], modelsStatus: 'error', errorCode: codeOf(error) })
      }
    },

    isAvailable: () => {
      const s = get().state
      return s !== null && s.blocked === null && s.projectEnabled !== null
    },

    remoteHost: () => {
      const s = get().state
      if (!s || !s.remote) return null
      if (s.settings.provider === 'openrouter') return OPENROUTER_HOST
      try {
        return new URL(s.settings.ollamaUrl).host
      } catch {
        return s.settings.ollamaUrl
      }
    },

    openDialog: () => set({ dialogOpen: true, chatErrorCode: null }),

    // Fermer la fenêtre n'interrompt pas la réponse : elle continue et s'y retrouve à la réouverture.
    closeDialog: () => set({ dialogOpen: false }),

    send: async (text) => {
      const clean = text.trim()
      const { streaming, messages } = get()
      if (clean === '' || streaming || !get().isAvailable()) return
      const requestId = newRequestId()
      const history = [
        ...messages.filter((m) => !m.interrupted || m.content !== ''),
        { role: 'user' as const, content: clean }
      ]
      set({
        messages: [...history, { role: 'assistant', content: '' }],
        streaming: true,
        chatErrorCode: null
      })
      stop()
      activeRequest = requestId
      stopListening = api().ai.onStream(onEvent)
      try {
        unwrap(
          await api().ai.chat({
            requestId,
            messages: history.map((m) => ({ role: m.role, content: m.content }))
          })
        )
      } catch (error) {
        stop()
        set((s) => ({
          messages: s.messages.slice(0, -1),
          streaming: false,
          chatErrorCode: codeOf(error)
        }))
      }
    },

    cancel: async () => {
      const requestId = activeRequest
      if (requestId === null) return
      stop()
      set((s) => {
        const messages = [...s.messages]
        const last = messages[messages.length - 1]
        if (last?.role === 'assistant') {
          if (last.content === '') messages.pop()
          else messages[messages.length - 1] = { ...last, interrupted: true }
        }
        return { messages, streaming: false }
      })
      try {
        await api().ai.cancel(requestId)
      } catch {
        /* l'interface n'attend plus rien : tant pis si le processus principal est déjà passé à autre chose */
      }
    },

    clearChat: () => {
      void get().cancel()
      set({ messages: [], streaming: false, chatErrorCode: null })
    }
  }
})
