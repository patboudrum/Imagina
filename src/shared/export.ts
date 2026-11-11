/**
 * Export (phase 11) : types, valeurs par défaut et modèles intégrés, partagés entre l'interface
 * et le processus principal. La logique de rendu vit dans `src/main/export/`.
 */

export const EXPORT_FORMATS = ['pdf', 'epub', 'docx', 'txt', 'md', 'html'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** Brouillon : mise en forme simple, avec ce qui aide à relire. Final : mise en page soignée, sans notes. */
export const EXPORT_MODES = ['draft', 'final'] as const
export type ExportMode = (typeof EXPORT_MODES)[number]

export const FONT_FAMILIES = ['serif', 'sans', 'mono'] as const
export type FontFamilyKey = (typeof FONT_FAMILIES)[number]

export const PAGE_SIZES = ['A4', 'A5', 'Letter'] as const
export type PageSize = (typeof PAGE_SIZES)[number]

export const RUNNING_HEADERS = ['none', 'title', 'author-title'] as const
export type RunningHeader = (typeof RUNNING_HEADERS)[number]

/** Titre des chapitres : le titre seul, « Chapitre 3 », ou « Chapitre 3 — Titre ». */
export const CHAPTER_STYLES = ['title', 'number', 'number-title'] as const
export type ChapterStyle = (typeof CHAPTER_STYLES)[number]

/** Séparateur de scènes : « * * * », une ligne vide, un filet, un ornement. */
export const SCENE_SEPARATORS = ['asterisks', 'blank', 'rule', 'ornament'] as const
export type SceneSeparator = (typeof SCENE_SEPARATORS)[number]

/** Texte du séparateur dans les formats « texte » (les autres le dessinent). */
export const SEPARATOR_TEXT: Record<SceneSeparator, string> = {
  asterisks: '* * *',
  blank: '',
  rule: '—————',
  ornament: '❦'
}

export type ExportScope = { kind: 'all' } | { kind: 'nodes'; ids: number[] }

export interface ExportContent {
  /** Page de titre (titre, auteur) : formats paginés et EPUB. */
  titlePage: boolean
  /** Table des matières (parties et chapitres). */
  toc: boolean
  /** Utiliser la couverture du projet (EPUB, première page des autres formats). */
  cover: boolean
  /** Brouillon seulement : synopsis, notes, statut, numéros de scène, titres de scène, filigrane. */
  synopsis: boolean
  notes: boolean
  status: boolean
  sceneNumbers: boolean
  sceneTitles: boolean
  watermark: boolean
}

export interface ExportStyle {
  fontFamily: FontFamilyKey
  /** Points. */
  fontSize: number
  /** Multiple de la taille du corps (1 = serré, 2 = double interligne). */
  lineHeight: number
  justify: boolean
  /** Retrait de première ligne des paragraphes (hors premier d'une section). */
  paragraphIndent: boolean
  pageSize: PageSize
  /** Marges en millimètres (toutes identiques). */
  marginMm: number
  pageNumbers: boolean
  runningHeader: RunningHeader
  chapterStyle: ChapterStyle
  /** Chaque partie / chapitre commence sur une nouvelle page. */
  chapterPageBreak: boolean
  sceneSeparator: SceneSeparator
  /** Typographie française : insécables avant « ; : ! ? » et dans les guillemets, apostrophes et « … » typographiques. */
  frenchTypography: boolean
}

export interface ExportOptions {
  format: ExportFormat
  mode: ExportMode
  scope: ExportScope
  /** Ne garder que les scènes ayant l'un de ces statuts (null = tous, sans statut compris). */
  statusIds: number[] | null
  content: ExportContent
  style: ExportStyle
}

/** Ce qu'un modèle enregistre : tout sauf le périmètre (qui dépend de la sélection du moment). */
export type TemplateOptions = Omit<ExportOptions, 'scope' | 'statusIds'>

export interface ExportTemplate {
  /** `builtin:…` (intégré, non modifiable) ou `user:N`. */
  id: string
  name: string
  builtin: boolean
  options: TemplateOptions
}

export const EXPORT_LIMITS = {
  templateNameChars: 60,
  maxTemplates: 50,
  maxScopeIds: 20_000,
  fontSizeMin: 8,
  fontSizeMax: 18,
  lineHeightMin: 1,
  lineHeightMax: 2.5,
  marginMin: 10,
  marginMax: 40,
  coverBytes: 10 * 1024 * 1024,
  /** Aperçu : au plus ce nombre de scènes (le reste est annoncé comme omis). */
  previewScenes: 40
} as const

export const DEFAULT_CONTENT: ExportContent = {
  titlePage: true,
  toc: false,
  cover: false,
  synopsis: false,
  notes: false,
  status: false,
  sceneNumbers: false,
  sceneTitles: false,
  watermark: false
}

export const DEFAULT_STYLE: ExportStyle = {
  fontFamily: 'serif',
  fontSize: 12,
  lineHeight: 1.5,
  justify: false,
  paragraphIndent: true,
  pageSize: 'A4',
  marginMm: 25,
  pageNumbers: true,
  runningHeader: 'none',
  chapterStyle: 'title',
  chapterPageBreak: true,
  sceneSeparator: 'asterisks',
  frenchTypography: true
}

export const DEFAULT_OPTIONS: ExportOptions = {
  format: 'pdf',
  mode: 'final',
  scope: { kind: 'all' },
  statusIds: null,
  content: DEFAULT_CONTENT,
  style: DEFAULT_STYLE
}

/** Mise en forme imposée au brouillon (le format et la taille de page restent au choix). */
export const DRAFT_STYLE: Omit<ExportStyle, 'pageSize'> = {
  fontFamily: 'serif',
  fontSize: 12,
  lineHeight: 1.5,
  justify: false,
  paragraphIndent: false,
  marginMm: 25,
  pageNumbers: true,
  runningHeader: 'none',
  chapterStyle: 'title',
  chapterPageBreak: false,
  sceneSeparator: 'asterisks',
  frenchTypography: false
}

/**
 * Options réellement appliquées : en brouillon, mise en forme simple ; en final, jamais de notes
 * ni de synopsis ni de filigrane. Les réglages saisis sont conservés tels quels dans l'interface.
 */
export function effectiveOptions(options: ExportOptions): ExportOptions {
  if (options.mode === 'draft') {
    return {
      ...options,
      style: { ...DRAFT_STYLE, pageSize: options.style.pageSize }
    }
  }
  return {
    ...options,
    content: {
      ...options.content,
      synopsis: false,
      notes: false,
      status: false,
      sceneNumbers: false,
      sceneTitles: false,
      watermark: false
    }
  }
}

/** Formats paginés (la taille de page, les marges et les numéros de page s'y appliquent). */
export function isPagedFormat(format: ExportFormat): boolean {
  return format === 'pdf' || format === 'docx'
}

/** Formats « texte brut » : aucune mise en forme, seulement le contenu à inclure. */
export function isPlainFormat(format: ExportFormat): boolean {
  return format === 'txt' || format === 'md'
}

export const FORMAT_EXTENSION: Record<ExportFormat, string> = {
  pdf: 'pdf',
  epub: 'epub',
  docx: 'docx',
  txt: 'txt',
  md: 'md',
  html: 'html'
}

/** Dimensions de page en millimètres (portrait). */
export const PAGE_DIMENSIONS_MM: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  Letter: { width: 215.9, height: 279.4 }
}

// ───────────────────────── Modèles intégrés ─────────────────────────

function template(
  id: string,
  name: string,
  options: Partial<TemplateOptions> & Pick<TemplateOptions, 'format'>
): ExportTemplate {
  return {
    id: `builtin:${id}`,
    name,
    builtin: true,
    options: {
      mode: 'final',
      content: DEFAULT_CONTENT,
      style: DEFAULT_STYLE,
      ...options
    }
  }
}

/** Les noms intégrés sont des clés de traduction (`export.templates.<id>`), pas du texte : voir `templateLabel`. */
export const BUILTIN_TEMPLATES: readonly ExportTemplate[] = [
  template('manuscript', 'manuscript', {
    format: 'docx',
    content: { ...DEFAULT_CONTENT, titlePage: true },
    style: {
      ...DEFAULT_STYLE,
      fontFamily: 'serif',
      fontSize: 12,
      lineHeight: 2,
      justify: false,
      paragraphIndent: true,
      pageSize: 'A4',
      marginMm: 25,
      runningHeader: 'author-title',
      chapterPageBreak: true
    }
  }),
  template('ebook', 'ebook', {
    format: 'epub',
    content: { ...DEFAULT_CONTENT, titlePage: true, toc: true, cover: true },
    style: { ...DEFAULT_STYLE, lineHeight: 1.5, justify: false, paragraphIndent: true }
  }),
  template('print', 'print', {
    format: 'pdf',
    content: { ...DEFAULT_CONTENT, titlePage: true, toc: true },
    style: {
      ...DEFAULT_STYLE,
      fontSize: 11,
      lineHeight: 1.35,
      justify: true,
      pageSize: 'A5',
      marginMm: 20,
      runningHeader: 'title'
    }
  }),
  template('review', 'review', {
    format: 'pdf',
    mode: 'draft',
    content: {
      ...DEFAULT_CONTENT,
      titlePage: false,
      synopsis: true,
      status: true,
      sceneNumbers: true,
      sceneTitles: true,
      watermark: true
    }
  }),
  template('plain', 'plain', {
    format: 'txt',
    content: { ...DEFAULT_CONTENT, titlePage: true }
  })
]

export function templateToOptions(
  tpl: TemplateOptions,
  scope: ExportScope,
  statusIds: number[] | null
): ExportOptions {
  return { ...tpl, scope, statusIds }
}

export function optionsToTemplate(options: ExportOptions): TemplateOptions {
  const { format, mode, content, style } = options
  return { format, mode, content: { ...content }, style: { ...style } }
}

// ───────────────────────── Aperçu et résultats ─────────────────────────

export interface ExportPreview {
  /** Document HTML complet à afficher dans un cadre isolé. */
  html: string
  words: number
  scenes: number
  /** Vrai si l'aperçu ne montre que le début du texte. */
  truncated: boolean
}

export interface ExportResult {
  /** Fichier écrit. */
  path: string
  words: number
  scenes: number
  bytes: number
}

export interface CoverInfo {
  /** Image sous forme d'URL `data:` (la CSP n'autorise pas `file:`). */
  dataUrl: string
  bytes: number
}

export interface ArchiveResult {
  path: string
  files: number
  bytes: number
}

/** Largeur (px) du document d'aperçu : une feuille à l'échelle pour les formats paginés, sinon une colonne de lecture. */
export function previewWidthPx(options: Pick<ExportOptions, 'format' | 'style'>): number {
  if (!isPagedFormat(options.format)) return 640 + 32
  return Math.ceil((PAGE_DIMENSIONS_MM[options.style.pageSize].width * 96) / 25.4) + 32
}
