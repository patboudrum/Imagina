import { useEffect, useState } from 'react'
import { applyAppearance } from '@renderer/lib/appearance'
import { resolveTheme, type ResolvedTheme } from '@renderer/lib/theme'
import { useUiStore } from '@renderer/store/ui-store'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Applique le thème (attribut `data-theme`) et le synchronise avec le thème natif. */
export function useTheme(): ResolvedTheme {
  const themeSource = useUiStore((s) => s.themeSource)
  const uiScale = useUiStore((s) => s.uiScale)
  const highContrast = useUiStore((s) => s.highContrast)
  const reduceMotion = useUiStore((s) => s.reduceMotion)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_QUERY).matches)

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY)
    const onChange = (e: MediaQueryListEvent): void => setSystemDark(e.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const resolved = resolveTheme(themeSource, systemDark)

  useEffect(() => {
    document.documentElement.dataset['theme'] = resolved
  }, [resolved])

  // Taille de l'interface, contraste renforcé et mouvement réduit (accessibilité).
  useEffect(() => {
    applyAppearance(document.documentElement, { uiScale, highContrast, reduceMotion })
  }, [uiScale, highContrast, reduceMotion])

  useEffect(() => {
    void window.imagina?.setThemeSource(themeSource)
  }, [themeSource])

  return resolved
}
