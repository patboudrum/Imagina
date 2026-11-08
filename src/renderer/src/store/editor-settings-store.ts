import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  DEFAULT_EDITOR_SETTINGS,
  sanitizeEditorSettings,
  type EditorSettings
} from '@renderer/lib/editor-settings'

export interface EditorSettingsState extends EditorSettings {
  /** Modifie un ou plusieurs réglages (toujours validés). */
  update: (patch: Partial<EditorSettings>) => void
  /** Rétablit l'affichage par défaut (police, taille, interligne, largeur, retrait). */
  reset: () => void
}

function pick(state: EditorSettings): EditorSettings {
  return sanitizeEditorSettings(state)
}

/**
 * Préférences d'affichage de l'éditeur, communes à tous les projets (stockage local).
 * Les valeurs lues sont validées : un stockage corrompu ne casse jamais l'éditeur.
 */
export const useEditorSettings = create<EditorSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_EDITOR_SETTINGS,
      update: (patch) => set((s) => sanitizeEditorSettings({ ...pick(s), ...patch })),
      reset: () =>
        set((s) => ({
          ...DEFAULT_EDITOR_SETTINGS,
          frenchTypography: s.frenchTypography,
          grammarEnabled: s.grammarEnabled,
          sessionGoal: s.sessionGoal
        }))
    }),
    {
      name: 'imagina-editor',
      version: 1,
      partialize: (s) => pick(s),
      merge: (persisted, current) => ({ ...current, ...sanitizeEditorSettings(persisted) })
    }
  )
)
