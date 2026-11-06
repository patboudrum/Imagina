import { THEME_SOURCES, type ThemeSource } from '@shared/ipc'

export type ResolvedTheme = 'light' | 'dark'

/** Thème effectif à appliquer, selon le choix de l'utilisateur et le thème système. */
export function resolveTheme(source: ThemeSource, systemPrefersDark: boolean): ResolvedTheme {
  if (source === 'system') return systemPrefersDark ? 'dark' : 'light'
  return source
}

/** Cycle clair → sombre → système → clair… */
export function nextThemeSource(current: ThemeSource): ThemeSource {
  const index = THEME_SOURCES.indexOf(current)
  return THEME_SOURCES[(index + 1) % THEME_SOURCES.length] ?? 'system'
}
