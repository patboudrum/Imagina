/**
 * Utilitaires purs sur les documents ProseMirror (JSON) : extraction de texte et comptage.
 * Utilisés par le processus principal pour alimenter `content_text` (recherche, statistiques).
 */

interface PmNode {
  type?: unknown
  text?: unknown
  content?: unknown
}

const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'listItem',
  'bulletList',
  'orderedList',
  'codeBlock',
  'horizontalRule',
  'sceneBreak'
])

function collect(node: unknown, out: string[]): void {
  if (typeof node !== 'object' || node === null) return
  const n = node as PmNode
  if (typeof n.text === 'string') {
    out.push(n.text)
    return
  }
  if (n.type === 'hardBreak') {
    out.push('\n')
    return
  }
  const children = Array.isArray(n.content) ? (n.content as unknown[]) : []
  const isBlock = typeof n.type === 'string' && BLOCK_TYPES.has(n.type)
  for (const child of children) {
    collect(child, out)
  }
  // Un saut de ligne sépare les blocs feuilles (paragraphes, titres…).
  const hasBlockChild = children.some(
    (c) =>
      typeof c === 'object' &&
      c !== null &&
      typeof (c as PmNode).type === 'string' &&
      BLOCK_TYPES.has((c as PmNode).type as string)
  )
  if (isBlock && !hasBlockChild) out.push('\n')
}

/** Texte brut d'un document ProseMirror ; une chaîne vide si le JSON est invalide. */
export function docToPlainText(docJson: string): string {
  let doc: unknown
  try {
    doc = JSON.parse(docJson)
  } catch {
    return ''
  }
  const parts: string[] = []
  collect(doc, parts)
  return parts.join('').replace(/\n+$/u, '')
}

/** Vérifie qu'une chaîne est un document ProseMirror (type « doc ») raisonnable. */
export function isDocJson(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const parsed = JSON.parse(value) as PmNode | null
    return typeof parsed === 'object' && parsed !== null && parsed.type === 'doc'
  } catch {
    return false
  }
}

/**
 * Nombre de mots : séparation par espaces (insécables compris) ; un « mot » doit contenir
 * au moins une lettre ou un chiffre (un tiret de dialogue seul ou « … » ne comptent pas).
 * « l'homme » compte pour un mot, comme dans les traitements de texte courants.
 */
export function countWords(text: string): number {
  let count = 0
  for (const token of text.split(/\s+/u)) {
    if (/[\p{L}\p{N}]/u.test(token)) count++
  }
  return count
}

/** Nombre de caractères (hors sauts de ligne), espaces inclus. */
export function countChars(text: string): number {
  return Array.from(text.replace(/\n/gu, '')).length
}

/** Construit un document ProseMirror à partir de texte brut (un paragraphe par ligne). */
export function textToDocJson(text: string): string {
  const lines = text.split('\n')
  const content = lines.map((line) =>
    line.length > 0
      ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
      : { type: 'paragraph' }
  )
  return JSON.stringify({ type: 'doc', content })
}

/** Nombre de caractères sans aucune espace (espaces insécables compris) ni saut de ligne. */
export function countCharsNoSpaces(text: string): number {
  return Array.from(text.replace(/\s/gu, '')).length
}

/** Vitesse de lecture silencieuse moyenne en français (mots par minute). */
export const READING_WORDS_PER_MINUTE = 230

/** Temps de lecture estimé, en minutes entières (0 pour un texte vide, au moins 1 sinon). */
export function readingMinutes(words: number): number {
  if (words <= 0) return 0
  return Math.max(1, Math.round(words / READING_WORDS_PER_MINUTE))
}

/** Nom de la marque ProseMirror qui lie un passage de texte à une fiche du Monde. */
export const MENTION_MARK = 'mention'

interface MarkedNode {
  type?: unknown
  text?: unknown
  content?: unknown
  marks?: unknown
}

function mentionIdOf(node: MarkedNode): number | null {
  if (typeof node.text !== 'string' || !Array.isArray(node.marks)) return null
  for (const mark of node.marks as unknown[]) {
    if (typeof mark !== 'object' || mark === null) continue
    const m = mark as { type?: unknown; attrs?: { entityId?: unknown } }
    if (m.type !== MENTION_MARK) continue
    const id = m.attrs?.entityId
    if (typeof id === 'number' && Number.isInteger(id) && id > 0) return id
  }
  return null
}

function walkMentions(node: unknown, counts: Map<number, number>): void {
  if (typeof node !== 'object' || node === null) return
  const children = (node as MarkedNode).content
  if (!Array.isArray(children)) return
  let previous: number | null = null
  for (const child of children as unknown[]) {
    if (typeof child !== 'object' || child === null) {
      previous = null
      continue
    }
    const id = mentionIdOf(child as MarkedNode)
    // Un lien coupé par une mise en forme (gras au milieu du nom) reste un seul lien.
    if (id !== null && id !== previous) counts.set(id, (counts.get(id) ?? 0) + 1)
    previous = id
    walkMentions(child, counts)
  }
}

/** Liens vers des fiches dans un document : identifiant de fiche → nombre de liens. */
export function countMentionLinks(docJson: string): Map<number, number> {
  const counts = new Map<number, number>()
  try {
    walkMentions(JSON.parse(docJson), counts)
  } catch {
    /* document illisible : aucun lien */
  }
  return counts
}
