import { EMPTY_DOC_JSON } from './project'

/** Opérations pures sur des documents ProseMirror sérialisés (fusion, scission). */

interface PmNode {
  type?: unknown
  content?: unknown
}

function blocksOf(docJson: string): PmNode[] {
  try {
    const doc = JSON.parse(docJson) as PmNode | null
    if (!doc || doc.type !== 'doc' || !Array.isArray(doc.content)) return []
    return doc.content as PmNode[]
  } catch {
    return []
  }
}

/** Vrai si le document ne contient aucun texte ni élément (seulement des paragraphes vides). */
export function isEmptyDocJson(docJson: string): boolean {
  return blocksOf(docJson).every(
    (b) => b.type === 'paragraph' && (!Array.isArray(b.content) || b.content.length === 0)
  )
}

/** Garantit qu'un document a au moins un bloc (un document sans contenu est invalide). */
export function normalizeDocJson(docJson: string): string {
  const blocks = blocksOf(docJson)
  if (blocks.length > 0) return docJson
  return EMPTY_DOC_JSON
}

/**
 * Assemble deux scènes : le texte de la seconde suit celui de la première, séparé par un
 * séparateur de scène. Un côté vide est simplement ignoré (jamais de séparateur en tête).
 */
export function mergeDocJson(first: string, second: string): string {
  if (isEmptyDocJson(second)) return normalizeDocJson(first)
  if (isEmptyDocJson(first)) return normalizeDocJson(second)
  return JSON.stringify({
    type: 'doc',
    content: [...blocksOf(first), { type: 'sceneBreak' }, ...blocksOf(second)]
  })
}
