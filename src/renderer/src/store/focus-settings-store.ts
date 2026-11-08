import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  DEFAULT_FOCUS_SETTINGS,
  sanitizeFocusSettings,
  type FocusSettings
} from '@renderer/lib/focus-settings'

export interface FocusSettingsState extends FocusSettings {
  update: (patch: Partial<FocusSettings>) => void
  reset: () => void
}

/** Préférences du mode sans distraction, communes à tous les projets (stockage local, validées à la lecture). */
export const useFocusSettings = create<FocusSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_FOCUS_SETTINGS,
      update: (patch) => set((s) => sanitizeFocusSettings({ ...s, ...patch })),
      reset: () => set({ ...DEFAULT_FOCUS_SETTINGS })
    }),
    {
      name: 'imagina-focus',
      version: 1,
      partialize: (s) => sanitizeFocusSettings(s),
      merge: (persisted, current) => ({ ...current, ...sanitizeFocusSettings(persisted) })
    }
  )
)
