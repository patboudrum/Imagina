/**
 * Réglages d'accessibilité de l'interface (phase 12c) : taille de l'interface, contraste renforcé,
 * mouvement réduit. Ils s'ajoutent au thème clair / sombre et sont mémorisés avec lui.
 */
export const UI_SCALE_LIMITS = { min: 80, max: 160, step: 10, default: 100 } as const

export interface Appearance {
  /** Taille de l'interface, en pourcentage (100 = normale). */
  uiScale: number
  /** Contraste renforcé : texte plus foncé / plus clair, bordures marquées. */
  highContrast: boolean
  /** Supprime les animations, même si le système ne le demande pas. */
  reduceMotion: boolean
}

export const DEFAULT_APPEARANCE: Appearance = {
  uiScale: UI_SCALE_LIMITS.default,
  highContrast: false,
  reduceMotion: false
}

export function sanitizeUiScale(value: unknown): number {
  const { min, max, step, default: fallback } = UI_SCALE_LIMITS
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value / step) * step))
}

/** Valide des réglages lus du stockage local : toute valeur invalide retombe sur le défaut. */
export function sanitizeAppearance(raw: unknown): Appearance {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    uiScale: sanitizeUiScale(v['uiScale']),
    highContrast:
      typeof v['highContrast'] === 'boolean' ? v['highContrast'] : DEFAULT_APPEARANCE.highContrast,
    reduceMotion:
      typeof v['reduceMotion'] === 'boolean' ? v['reduceMotion'] : DEFAULT_APPEARANCE.reduceMotion
  }
}

/** Applique les réglages à la racine du document (variables et attributs lus par le CSS). */
export function applyAppearance(root: HTMLElement, appearance: Appearance): void {
  root.style.setProperty('--ui-scale', String(appearance.uiScale / 100))
  if (appearance.highContrast) root.dataset['contrast'] = 'high'
  else delete root.dataset['contrast']
  if (appearance.reduceMotion) root.dataset['motion'] = 'reduced'
  else delete root.dataset['motion']
}
