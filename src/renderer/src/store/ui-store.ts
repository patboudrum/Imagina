import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { isThemeSource, type ThemeSource } from '@shared/ipc'
import { isSectionId, type SectionId } from '@shared/sections'
import { DEFAULT_APPEARANCE, sanitizeAppearance, type Appearance } from '@renderer/lib/appearance'
import { nextThemeSource } from '@renderer/lib/theme'

export type View = 'home' | 'workspace'

export interface UiState extends Appearance {
  view: View
  section: SectionId
  themeSource: ThemeSource
  inspectorOpen: boolean
  paletteOpen: boolean
  /** Mode sans distraction actif (jamais mémorisé : l'application démarre toujours en mode normal). */
  focusMode: boolean

  enterWorkspace: () => void
  closeProject: () => void
  setSection: (section: SectionId) => void
  setThemeSource: (source: ThemeSource) => void
  /** Modifie la taille de l'interface, le contraste ou le mouvement (valeurs validées). */
  setAppearance: (patch: Partial<Appearance>) => void
  cycleTheme: () => void
  toggleInspector: () => void
  openPalette: () => void
  closePalette: () => void
  setFocusMode: (active: boolean) => void
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      view: 'home',
      section: 'cartable',
      themeSource: 'system',
      ...DEFAULT_APPEARANCE,
      inspectorOpen: true,
      paletteOpen: false,
      focusMode: false,

      enterWorkspace: () => set({ view: 'workspace' }),
      closeProject: () => set({ view: 'home', paletteOpen: false, focusMode: false }),
      // La section est mémorisée : revenir à une section retrouve son état (positions futures).
      setSection: (section) => set({ section, paletteOpen: false }),
      setThemeSource: (themeSource) => set({ themeSource }),
      setAppearance: (patch) =>
        set((s) =>
          sanitizeAppearance({
            uiScale: s.uiScale,
            highContrast: s.highContrast,
            reduceMotion: s.reduceMotion,
            ...patch
          })
        ),
      cycleTheme: () => set((s) => ({ themeSource: nextThemeSource(s.themeSource) })),
      toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
      openPalette: () => set({ paletteOpen: true }),
      closePalette: () => set({ paletteOpen: false }),
      setFocusMode: (focusMode) => set({ focusMode })
    }),
    {
      name: 'imagina-ui',
      version: 1,
      // Seules les préférences durables sont persistées.
      partialize: (s) => ({
        themeSource: s.themeSource,
        inspectorOpen: s.inspectorOpen,
        uiScale: s.uiScale,
        highContrast: s.highContrast,
        reduceMotion: s.reduceMotion
      }),
      // Valide les données lues : un stockage corrompu ne doit jamais casser le démarrage.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<UiState>
        return {
          ...current,
          ...sanitizeAppearance(p),
          themeSource: isThemeSource(p.themeSource) ? p.themeSource : current.themeSource,
          inspectorOpen:
            typeof p.inspectorOpen === 'boolean' ? p.inspectorOpen : current.inspectorOpen,
          section: isSectionId(current.section) ? current.section : 'cartable'
        }
      }
    }
  )
)
