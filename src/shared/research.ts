/**
 * Recherche – documentation (phase 7) : types, limites et logique pure partagés par le processus
 * principal et l'interface (adresses web, filtres, tri).
 */

export const RESEARCH_KINDS = [
  'note',
  'url',
  'quote',
  'image',
  'pdf',
  'text',
  'docx',
  'file'
] as const
export type ResearchKind = (typeof RESEARCH_KINDS)[number]

export function isResearchKind(value: unknown): value is ResearchKind {
  return typeof value === 'string' && (RESEARCH_KINDS as readonly string[]).includes(value)
}

/** Types créés par l'auteur (sans fichier) ; les autres viennent d'un fichier importé. */
export const WRITTEN_KINDS: readonly ResearchKind[] = ['note', 'url', 'quote']

export function isFileKind(kind: ResearchKind): boolean {
  return !WRITTEN_KINDS.includes(kind)
}

export const RESEARCH_LIMITS = {
  title: 300,
  body: 500_000,
  url: 2_000,
  source: 300,
  caption: 500,
  folderName: 80,
  maxFolders: 200,
  maxItems: 20_000,
  maxLinksPerItem: 500,
  /** Taille maximale d'un fichier importé (octets). */
  fileBytes: 100 * 1024 * 1024,
  /** Fichiers importés en une seule opération. */
  maxImportBatch: 50,
  /** Texte lu pour l'aperçu d'un fichier texte ou DOCX (caractères). */
  previewChars: 200_000,
  /** Longueur de l'extrait de texte placé dans la liste légère. */
  excerptChars: 300,
  /** Délai avant effacement définitif des fichiers de documents supprimés (jours). */
  assetGraceDays: 30
} as const

export type ResearchLinkKind = 'node' | 'entity'

export interface ResearchFolder {
  id: number
  name: string
  position: number
}

/** Élément de la liste légère (sans le texte complet : relu à la demande). */
export interface ResearchItemSummary {
  id: number
  kind: ResearchKind
  folderId: number | null
  title: string
  url: string
  source: string
  caption: string
  /** Début du texte (note, citation, extrait). */
  excerpt: string
  /** Nom d'origine du fichier importé ('' sans fichier). */
  fileName: string
  fileSize: number
  tagIds: number[]
  trashed: boolean
  createdAt: string
  updatedAt: string
}

export interface ResearchLink {
  itemId: number
  kind: ResearchLinkKind
  /** Identifiant de l'élément du plan (`node`) ou de la fiche du Monde (`entity`). */
  targetId: number
}

/** État complet de la Recherche, renvoyé après chaque opération de structure. */
export interface ResearchChange {
  folders: ResearchFolder[]
  items: ResearchItemSummary[]
  links: ResearchLink[]
  /** Élément créé ou restauré (à sélectionner). */
  focusId: number | null
}

export interface ResearchDetail {
  id: number
  body: string
}

export interface ResearchPatch {
  title?: string
  body?: string
  url?: string
  source?: string
  caption?: string
  folderId?: number | null
}

export interface ResearchCreateInput {
  kind: 'note' | 'url' | 'quote'
  title: string
  folderId: number | null
  url?: string
}

export interface ResearchImportFile {
  name: string
  data: Uint8Array
}

export interface ResearchImportResult {
  change: ResearchChange
  imported: number
  failed: number
}

/** Contenu binaire d'un document importé (affichage d'une image, d'un PDF). */
export interface ResearchFileData {
  kind: ResearchKind
  mime: string
  name: string
  data: Uint8Array
}

export interface PreviewParagraph {
  style: 'h1' | 'h2' | 'h3' | 'p' | 'li'
  text: string
}

/** Aperçu textuel d'un fichier texte, Markdown ou DOCX. */
export type ResearchPreview =
  | { type: 'text'; text: string; truncated: boolean; markdown: boolean }
  | { type: 'docx'; paragraphs: PreviewParagraph[]; truncated: boolean }

// ───────────────────────── Adresses web ─────────────────────────

/**
 * Adresse saisie → adresse complète http(s). Sans schéma, « https:// » est ajouté.
 * Renvoie null si l'adresse n'est pas exploitable (autres schémas refusés : `javascript:`,
 * `file:`, `data:`…). Une chaîne vide est permise par l'appelant (pas d'adresse).
 */
export function normalizeWebUrl(input: string): string | null {
  const raw = input.trim()
  if (raw.length === 0 || raw.length > RESEARCH_LIMITS.url) return null
  if (/\s/u.test(raw)) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/iu.test(raw)
  // « localhost:3000 » ressemble à un schéma : on ne devine que pour « mot.mot… » et « //… ».
  const candidate = hasScheme ? raw : `https://${raw.replace(/^\/\//u, '')}`
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.hostname.length === 0) return null
  return url.href
}

/** Nom de domaine d'une adresse (affichage discret dans la liste). */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, '')
  } catch {
    return ''
  }
}

// ───────────────────────── Fichiers ─────────────────────────

const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'text']

export function isMarkdownName(name: string): boolean {
  return /\.(md|markdown)$/iu.test(name)
}

export function isTextName(name: string): boolean {
  const ext = /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toLowerCase()
  return ext !== undefined && TEXT_EXTENSIONS.includes(ext)
}

/** Nom de fichier affichable : sans chemin, sans caractère de contrôle, borné. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/u).pop() ?? ''
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f]/gu, '').trim()
  const chars = Array.from(clean)
  return chars.length > 200 ? chars.slice(0, 200).join('') : clean
}

/** Titre proposé pour un fichier importé : son nom sans l'extension. */
export function titleFromFileName(name: string): string {
  const clean = cleanFileName(name)
  const withoutExt = clean.replace(/\.[^.]{1,10}$/u, '')
  const title = withoutExt.length > 0 ? withoutExt : clean
  return Array.from(title).slice(0, RESEARCH_LIMITS.title).join('')
}

/** Taille lisible (« 1,4 Mo »), en unités françaises. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  const units = ['Ko', 'Mo', 'Go']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const text = value >= 10 ? Math.round(value).toString() : value.toFixed(1).replace('.', ',')
  return `${text} ${units[unit]}`
}

// ───────────────────────── Filtres et tri ─────────────────────────

export type ResearchSort = 'updated' | 'created' | 'title' | 'kind'

export const RESEARCH_SORTS: readonly ResearchSort[] = ['updated', 'created', 'title', 'kind']

export function isResearchSort(value: unknown): value is ResearchSort {
  return typeof value === 'string' && (RESEARCH_SORTS as readonly string[]).includes(value)
}

/** Sélection de dossier : tous, sans dossier, ou un dossier précis. */
export type FolderFilter = 'all' | 'none' | number

export interface ResearchFilter {
  folder: FolderFilter
  /** Types retenus ; vide = tous. */
  kinds: readonly ResearchKind[]
  tagId: number | null
  /** Texte déjà normalisé (casse et accents) ; vide = pas de recherche. */
  query: string
}

/** Texte cherché dans la liste légère (titre, adresse, source, légende, nom du fichier, début du texte). */
export function searchableText(item: ResearchItemSummary): string {
  return [item.title, item.url, item.source, item.caption, item.fileName, item.excerpt].join('\n')
}

/**
 * Éléments actifs correspondant au filtre, dans l'ordre demandé. `normalize` est fourni par
 * l'appelant (insensible à la casse et aux accents) pour garder ce module sans dépendance.
 */
export function filterResearchItems(
  items: readonly ResearchItemSummary[],
  filter: ResearchFilter,
  normalize: (text: string) => string
): ResearchItemSummary[] {
  const words = filter.query.split(/\s+/u).filter(Boolean)
  return items.filter((item) => {
    if (item.trashed) return false
    if (filter.folder === 'none' && item.folderId !== null) return false
    if (typeof filter.folder === 'number' && item.folderId !== filter.folder) return false
    if (filter.kinds.length > 0 && !filter.kinds.includes(item.kind)) return false
    if (filter.tagId !== null && !item.tagIds.includes(filter.tagId)) return false
    if (words.length > 0) {
      const haystack = normalize(searchableText(item))
      if (!words.every((w) => haystack.includes(w))) return false
    }
    return true
  })
}

export function sortResearchItems(
  items: readonly ResearchItemSummary[],
  sort: ResearchSort,
  collator: (a: string, b: string) => number
): ResearchItemSummary[] {
  const copy = [...items]
  copy.sort((a, b) => {
    switch (sort) {
      case 'title':
        return collator(a.title, b.title) || a.id - b.id
      case 'kind':
        return (
          RESEARCH_KINDS.indexOf(a.kind) - RESEARCH_KINDS.indexOf(b.kind) ||
          collator(a.title, b.title) ||
          a.id - b.id
        )
      case 'created':
        return b.createdAt.localeCompare(a.createdAt) || b.id - a.id
      case 'updated':
        return b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id
    }
  })
  return copy
}
