import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  comboProblem,
  DEFAULT_SHORTCUTS,
  findConflict,
  MAX_BINDINGS,
  resolveBindings,
  sanitizeOverrides,
  type Bindings,
  type ComboProblem,
  type Overrides,
  type ShortcutId
} from '@renderer/lib/shortcuts'

export type AddResult =
  | { ok: true }
  | { ok: false; reason: ComboProblem | 'conflict' | 'full'; conflictWith?: ShortcutId }

export interface ShortcutsState {
  /** Raccourcis modifiés par l'utilisateur (ce qui n'y figure pas garde sa valeur par défaut). */
  overrides: Overrides
  /** Vrai pendant qu'une combinaison est enregistrée dans les Paramètres : rien ne se déclenche. */
  recording: boolean
  setRecording: (recording: boolean) => void
  /** Ajoute une combinaison à une action ; refuse un conflit, une combinaison réservée, une liste pleine. */
  add: (id: ShortcutId, combo: string) => AddResult
  remove: (id: ShortcutId, combo: string) => void
  reset: (id: ShortcutId) => void
  resetAll: () => void
}

export function bindingsOf(state: Pick<ShortcutsState, 'overrides'>): Bindings {
  return resolveBindings(state.overrides)
}

/** Raccourcis personnalisables, communs à tous les projets (stockage local, validés à la lecture). */
export const useShortcuts = create<ShortcutsState>()(
  persist(
    (set, get) => ({
      overrides: {},
      recording: false,
      setRecording: (recording) => set({ recording }),
      add: (id, combo) => {
        const problem = comboProblem(combo)
        if (problem) return { ok: false, reason: problem }
        const bindings = bindingsOf(get())
        const conflict = findConflict(bindings, combo, id)
        if (conflict) return { ok: false, reason: 'conflict', conflictWith: conflict }
        const own = bindings[id]
        if (own.includes(combo)) return { ok: true }
        if (own.length >= MAX_BINDINGS) return { ok: false, reason: 'full' }
        set((s) => ({ overrides: { ...s.overrides, [id]: [...own, combo] } }))
        return { ok: true }
      },
      remove: (id, combo) =>
        set((s) => ({
          overrides: {
            ...s.overrides,
            [id]: bindingsOf(s)[id].filter((c) => c !== combo)
          }
        })),
      reset: (id) =>
        set((s) => {
          const next = { ...s.overrides }
          delete next[id]
          return { overrides: next }
        }),
      resetAll: () => set({ overrides: {} })
    }),
    {
      name: 'imagina-shortcuts',
      version: 1,
      partialize: (s) => ({ overrides: s.overrides }),
      merge: (persisted, current) => ({
        ...current,
        overrides: sanitizeOverrides((persisted as { overrides?: unknown } | null)?.overrides)
      })
    }
  )
)

/** Vrai si les raccourcis de cette action diffèrent des défauts. */
export function isCustomized(overrides: Overrides, id: ShortcutId): boolean {
  const own = overrides[id]
  if (!own) return false
  const defaults = DEFAULT_SHORTCUTS[id]
  return own.length !== defaults.length || own.some((c, i) => c !== defaults[i])
}
