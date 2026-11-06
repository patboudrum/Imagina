/** Contrat IPC partagé entre le processus principal, le preload et l'interface. */

export type ThemeSource = 'light' | 'dark' | 'system'

export const THEME_SOURCES: readonly ThemeSource[] = ['light', 'dark', 'system']

export function isThemeSource(value: unknown): value is ThemeSource {
  return typeof value === 'string' && (THEME_SOURCES as readonly string[]).includes(value)
}

/** Canaux IPC (un seul endroit pour éviter les chaînes magiques). */
export const IPC = {
  setThemeSource: 'theme:set-source',
  getAppInfo: 'app:get-info'
} as const

export interface AppInfo {
  name: string
  version: string
  platform: string
}

/** API exposée à l'interface via `window.imagina` (preload, contextIsolation). */
export interface ImaginaApi {
  /** Synchronise le thème natif (barre de titre, menus) avec le thème choisi. */
  setThemeSource(source: ThemeSource): Promise<void>
  getAppInfo(): Promise<AppInfo>
}
