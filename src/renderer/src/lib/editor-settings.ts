import type { CSSProperties } from 'react'

/** Polices proposées pour l'éditeur (Literata et Inter sont embarquées : hors ligne). */
export const EDITOR_FONTS = ['literata', 'inter', 'georgia', 'system'] as const
export type EditorFont = (typeof EDITOR_FONTS)[number]

export const FONT_STACKS: Record<EditorFont, string> = {
  literata: "'Literata Variable', Georgia, 'Times New Roman', serif",
  inter: "'Inter Variable', system-ui, -apple-system, 'Segoe UI', 'Noto Sans', sans-serif",
  georgia: "Georgia, 'Times New Roman', 'Liberation Serif', serif",
  system: "system-ui, -apple-system, 'Segoe UI', 'Noto Sans', sans-serif"
}

/**
 * Thèmes de la page d'écriture : « auto » suit le thème de l'application ; « paper » et « sepia »
 * donnent une page claire, même dans l'application sombre (phase 12c). Le mode sans distraction
 * a son propre fond, qui l'emporte quand il est choisi.
 */
export const EDITOR_THEMES = ['auto', 'paper', 'sepia'] as const
export type EditorTheme = (typeof EDITOR_THEMES)[number]

export function isEditorTheme(value: unknown): value is EditorTheme {
  return typeof value === 'string' && (EDITOR_THEMES as readonly string[]).includes(value)
}

/** Attribut `data-editor-theme` à poser sur la page d'écriture (absent pour « auto »). */
export function editorThemeAttr(settings: Pick<EditorSettings, 'theme'>): EditorTheme | undefined {
  return settings.theme === 'auto' ? undefined : settings.theme
}

/** Bornes des réglages numériques (utilisées par l'interface et par la validation). */
export const EDITOR_LIMITS = {
  fontSize: { min: 14, max: 28, step: 1 },
  lineHeight: { min: 1.2, max: 2.4, step: 0.05 },
  /** Largeur de la colonne de texte, en caractères (« ch »). */
  columnWidth: { min: 40, max: 110, step: 5 },
  /** Retrait de première ligne, en « em ». */
  paragraphIndent: { min: 0, max: 3, step: 0.25 },
  goal: { min: 1, max: 1_000_000 }
} as const

export interface EditorSettings {
  fontFamily: EditorFont
  /** Couleurs de la page d'écriture. */
  theme: EditorTheme
  fontSize: number
  lineHeight: number
  columnWidth: number
  paragraphIndent: number
  /** Typographie française à la frappe (espaces insécables, guillemets…). */
  frenchTypography: boolean
  /** Correction orthographique et grammaticale (réglage global ; chaque projet peut aussi la couper). */
  grammarEnabled: boolean
  /** Objectif de mots pour la session d'écriture en cours (null = aucun). */
  sessionGoal: number | null
}

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  fontFamily: 'literata',
  theme: 'auto',
  fontSize: 18,
  lineHeight: 1.7,
  columnWidth: 70,
  paragraphIndent: 0,
  frenchTypography: true,
  grammarEnabled: true,
  sessionGoal: null
}

export function isEditorFont(value: unknown): value is EditorFont {
  return typeof value === 'string' && (EDITOR_FONTS as readonly string[]).includes(value)
}

function clamp(value: unknown, fallback: number, min: number, max: number, step: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const bounded = Math.min(max, Math.max(min, value))
  // Arrondi au pas, sans bruit de virgule flottante.
  return Number((Math.round(bounded / step) * step).toFixed(4))
}

export function sanitizeGoal(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  const { min, max } = EDITOR_LIMITS.goal
  return value >= min && value <= max ? value : null
}

/** Valide des réglages lus du stockage local : toute valeur invalide retombe sur le défaut. */
export function sanitizeEditorSettings(raw: unknown): EditorSettings {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_EDITOR_SETTINGS
  const L = EDITOR_LIMITS
  return {
    fontFamily: isEditorFont(v['fontFamily']) ? v['fontFamily'] : d.fontFamily,
    theme: isEditorTheme(v['theme']) ? v['theme'] : d.theme,
    fontSize: clamp(v['fontSize'], d.fontSize, L.fontSize.min, L.fontSize.max, L.fontSize.step),
    lineHeight: clamp(
      v['lineHeight'],
      d.lineHeight,
      L.lineHeight.min,
      L.lineHeight.max,
      L.lineHeight.step
    ),
    columnWidth: clamp(
      v['columnWidth'],
      d.columnWidth,
      L.columnWidth.min,
      L.columnWidth.max,
      L.columnWidth.step
    ),
    paragraphIndent: clamp(
      v['paragraphIndent'],
      d.paragraphIndent,
      L.paragraphIndent.min,
      L.paragraphIndent.max,
      L.paragraphIndent.step
    ),
    frenchTypography:
      typeof v['frenchTypography'] === 'boolean' ? v['frenchTypography'] : d.frenchTypography,
    grammarEnabled:
      typeof v['grammarEnabled'] === 'boolean' ? v['grammarEnabled'] : d.grammarEnabled,
    sessionGoal: sanitizeGoal(v['sessionGoal'])
  }
}

/** Variables CSS appliquées à la zone d'écriture (voir editor.css). */
export function editorCssVars(settings: EditorSettings): CSSProperties {
  return {
    '--editor-font': FONT_STACKS[settings.fontFamily],
    '--editor-font-size': `${settings.fontSize}px`,
    '--editor-line-height': String(settings.lineHeight),
    '--editor-column': `${settings.columnWidth}ch`,
    '--editor-indent': `${settings.paragraphIndent}em`
  } as CSSProperties
}
