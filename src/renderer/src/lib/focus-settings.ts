/** Réglages propres au mode sans distraction (les réglages de texte sont ceux de l'éditeur). */

/** Ce qui reste net autour du curseur : rien, la phrase ou le paragraphe courant. */
export const FOCUS_LEVELS = ['off', 'sentence', 'paragraph'] as const
export type FocusLevel = (typeof FOCUS_LEVELS)[number]

/** Fonds proposés en mode sans distraction (« theme » = ceux du thème clair/sombre en cours). */
export const FOCUS_BACKGROUNDS = ['theme', 'sepia', 'slate'] as const
export type FocusBackground = (typeof FOCUS_BACKGROUNDS)[number]

export interface FocusSettings {
  /** La ligne courante reste au centre de l'écran (mode machine à écrire). */
  typewriter: boolean
  focusLevel: FocusLevel
  background: FocusBackground
  /** Petits sons de frappe et carillon d'objectif atteint (désactivés par défaut). */
  sounds: boolean
  /** Compteur de mots discret en bas de l'écran. */
  showCounter: boolean
  /** Met aussi la fenêtre en plein écran. */
  fullscreen: boolean
}

export const DEFAULT_FOCUS_SETTINGS: FocusSettings = {
  typewriter: false,
  focusLevel: 'off',
  background: 'theme',
  sounds: false,
  showCounter: true,
  fullscreen: true
}

export function isFocusLevel(value: unknown): value is FocusLevel {
  return typeof value === 'string' && (FOCUS_LEVELS as readonly string[]).includes(value)
}

export function isFocusBackground(value: unknown): value is FocusBackground {
  return typeof value === 'string' && (FOCUS_BACKGROUNDS as readonly string[]).includes(value)
}

/** Valide des réglages lus du stockage local : toute valeur invalide retombe sur le défaut. */
export function sanitizeFocusSettings(raw: unknown): FocusSettings {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_FOCUS_SETTINGS
  const bool = (key: keyof FocusSettings, fallback: boolean): boolean =>
    typeof v[key] === 'boolean' ? v[key] : fallback
  return {
    typewriter: bool('typewriter', d.typewriter),
    focusLevel: isFocusLevel(v['focusLevel']) ? v['focusLevel'] : d.focusLevel,
    background: isFocusBackground(v['background']) ? v['background'] : d.background,
    sounds: bool('sounds', d.sounds),
    showCounter: bool('showCounter', d.showCounter),
    fullscreen: bool('fullscreen', d.fullscreen)
  }
}
