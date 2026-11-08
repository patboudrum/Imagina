import { create } from 'zustand'

/**
 * Panneau de référence : un document de recherche affiché à côté de l'éditeur.
 * État d'interface seulement (rien n'est enregistré dans le projet).
 */
export interface ReferenceState {
  open: boolean
  itemId: number | null
  setOpen: (open: boolean) => void
  toggle: () => void
  /** Affiche ce document dans le panneau (et l'ouvre). */
  pin: (itemId: number) => void
  reset: () => void
}

export const useReferenceStore = create<ReferenceState>()((set) => ({
  open: false,
  itemId: null,
  setOpen: (open) => set({ open }),
  toggle: () => set((s) => ({ open: !s.open })),
  pin: (itemId) => set({ open: true, itemId }),
  reset: () => set({ open: false, itemId: null })
}))
