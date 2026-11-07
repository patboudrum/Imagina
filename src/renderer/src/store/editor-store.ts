import { create } from 'zustand'

/** Compteurs en direct de la scène en cours d'édition. */
export interface LiveStats {
  nodeId: number
  words: number
  chars: number
  charsNoSpaces: number
  readingMinutes: number
}

export interface EditorState {
  stats: LiveStats | null
  setStats: (stats: LiveStats | null) => void
}

export const useEditorStore = create<EditorState>()((set) => ({
  stats: null,
  setStats: (stats) => set({ stats })
}))
