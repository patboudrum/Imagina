import { create } from 'zustand'
import { AppError, isErrorCode, type ErrorCode } from '@shared/errors'
import type { ImportOptions, ImportPreview, ImportResult } from '@shared/import'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { useProjectStore } from './project-store'

/**
 * Import d'un manuscrit : aperçu en attente (côté processus principal), réglages, éléments écartés.
 * L'aperçu est recalculé à chaque changement de réglage ; une réponse tardive est ignorée.
 */

interface ImportState {
  /** Vrai pendant la boîte de dialogue native de choix du fichier. */
  choosing: boolean
  preview: ImportPreview | null
  options: ImportOptions | null
  /** Éléments de l'aperçu écartés (clés de l'aperçu courant). */
  excluded: number[]
  /** Partie d'accueil (import sans parties) ; null = fin du manuscrit. */
  parentId: number | null
  working: boolean
  loading: boolean
  errorCode: ErrorCode | null
  result: ImportResult | null

  start: () => Promise<void>
  setOptions: (patch: Partial<ImportOptions>) => Promise<void>
  toggleExcluded: (key: number) => void
  setParent: (id: number | null) => void
  apply: () => Promise<boolean>
  close: () => Promise<void>
  clearError: () => void
}

let request = 0

function codeOf(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code
  const code = (error as { code?: unknown } | null)?.code
  return isErrorCode(code) ? code : 'unknown'
}

const EMPTY = {
  choosing: false,
  preview: null,
  options: null,
  excluded: [] as number[],
  parentId: null,
  working: false,
  loading: false,
  result: null
}

export const useImportStore = create<ImportState>()((set, get) => ({
  ...EMPTY,
  errorCode: null,

  start: async () => {
    if (get().choosing || get().working) return
    set({ choosing: true, errorCode: null, result: null })
    try {
      // Le fichier est choisi dans une boîte de dialogue native, côté processus principal.
      const preview = unwrap(await api().import.choose())
      request++
      set({
        choosing: false,
        preview,
        options: preview?.options ?? null,
        excluded: [],
        parentId: null
      })
    } catch (error) {
      set({ choosing: false, errorCode: codeOf(error) })
    }
  },

  setOptions: async (patch) => {
    const { preview, options } = get()
    if (!preview || !options) return
    const next = { ...options, ...patch }
    const mine = ++request
    set({ options: next, loading: true, errorCode: null })
    try {
      const fresh = unwrap(await api().import.preview(preview.token, next))
      if (mine !== request) return
      // Les clés d'éléments changent avec les réglages : on repart sans éléments écartés.
      set({ preview: fresh, loading: false, excluded: [] })
    } catch (error) {
      if (mine === request) set({ loading: false, errorCode: codeOf(error) })
    }
  },

  toggleExcluded: (key) =>
    set((s) => ({
      excluded: s.excluded.includes(key)
        ? s.excluded.filter((k) => k !== key)
        : [...s.excluded, key]
    })),

  setParent: (parentId) => set({ parentId }),

  apply: async () => {
    const { preview, options, excluded, parentId, working } = get()
    if (!preview || !options || working) return false
    request++
    set({ working: true, errorCode: null })
    try {
      // L'import ajoute à la fin du plan : le texte en cours de frappe est enregistré d'abord.
      await flushAll()
      const outcome = unwrap(
        await api().import.apply({ token: preview.token, options, excluded, parentId })
      )
      useProjectStore.getState().applyPlanChange(outcome.change)
      set({ ...EMPTY, result: outcome.result })
      useProjectStore.getState().showNotice('notices.imported')
      return true
    } catch (error) {
      set({ working: false, errorCode: codeOf(error) })
      return false
    }
  },

  close: async () => {
    const token = get().preview?.token
    request++
    set({ ...EMPTY })
    if (token) {
      try {
        await api().import.cancel(token)
      } catch {
        /* l'import en attente disparaît de toute façon à la fermeture du projet */
      }
    }
  },

  clearError: () => set({ errorCode: null })
}))
