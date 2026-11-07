import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { EMPTY_FILTER, isGroupBy, type GroupBy, type NodeFilter } from '@renderer/lib/node-filter'

/** Modes d'affichage du Cartable. */
export const CARTABLE_VIEWS = ['write', 'cards', 'outline', 'manuscript'] as const
export type CartableView = (typeof CARTABLE_VIEWS)[number]

export function isCartableView(value: unknown): value is CartableView {
  return typeof value === 'string' && (CARTABLE_VIEWS as readonly string[]).includes(value)
}

export interface CartableState {
  view: CartableView
  /** Éléments repliés dans l'arborescence. */
  collapsed: number[]
  filter: NodeFilter
  groupBy: GroupBy
  /** Élément dont le titre est en cours de modification dans l'arborescence. */
  renamingId: number | null
  trashOpen: boolean
  statusManagerOpen: boolean
  tagManagerOpen: boolean

  setView: (view: CartableView) => void
  toggleCollapsed: (id: number) => void
  expand: (id: number) => void
  setFilter: (patch: Partial<NodeFilter>) => void
  resetFilter: () => void
  setGroupBy: (groupBy: GroupBy) => void
  startRename: (id: number | null) => void
  setTrashOpen: (open: boolean) => void
  setStatusManagerOpen: (open: boolean) => void
  setTagManagerOpen: (open: boolean) => void
  /** Remet à zéro ce qui est propre à un projet (à l'ouverture ou à la fermeture). */
  resetForProject: () => void
}

export const useCartableStore = create<CartableState>()(
  persist(
    (set) => ({
      view: 'write',
      collapsed: [],
      filter: EMPTY_FILTER,
      groupBy: 'none',
      renamingId: null,
      trashOpen: false,
      statusManagerOpen: false,
      tagManagerOpen: false,

      setView: (view) => set({ view }),
      toggleCollapsed: (id) =>
        set((s) => ({
          collapsed: s.collapsed.includes(id)
            ? s.collapsed.filter((x) => x !== id)
            : [...s.collapsed, id]
        })),
      expand: (id) => set((s) => ({ collapsed: s.collapsed.filter((x) => x !== id) })),
      setFilter: (patch) => set((s) => ({ filter: { ...s.filter, ...patch } })),
      resetFilter: () => set({ filter: EMPTY_FILTER }),
      setGroupBy: (groupBy) => set({ groupBy }),
      startRename: (renamingId) => set({ renamingId }),
      setTrashOpen: (trashOpen) => set({ trashOpen }),
      setStatusManagerOpen: (statusManagerOpen) => set({ statusManagerOpen }),
      setTagManagerOpen: (tagManagerOpen) => set({ tagManagerOpen }),
      resetForProject: () =>
        set({
          collapsed: [],
          filter: EMPTY_FILTER,
          groupBy: 'none',
          renamingId: null,
          trashOpen: false,
          statusManagerOpen: false,
          tagManagerOpen: false
        })
    }),
    {
      name: 'imagina-cartable',
      version: 1,
      // Seuls le mode d'affichage et le regroupement sont mémorisés entre les sessions.
      partialize: (s) => ({ view: s.view }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<CartableState>
        return {
          ...current,
          view: isCartableView(p.view) ? p.view : current.view,
          groupBy: isGroupBy(current.groupBy) ? current.groupBy : 'none'
        }
      }
    }
  )
)
