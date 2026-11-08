import type { Node as PMNode } from '@tiptap/pm/model'

/**
 * Position, dans le document, d'une occurrence trouvée par la recherche : `block` est le
 * numéro du bloc de texte (paragraphe, titre…) dans l'ordre du document, `start`/`end` sont
 * des positions dans le texte de ce bloc (sauts de ligne = un caractère). Même numérotation
 * que `docBlocks` (`@shared/search-engine`), qui a trouvé l'occurrence.
 */
export function findRevealRange(
  doc: PMNode,
  block: number,
  start: number,
  end: number
): { from: number; to: number } | null {
  let index = 0
  let range: { from: number; to: number } | null = null
  doc.descendants((node, pos) => {
    if (range) return false
    if (!node.isTextblock) return true
    if (index === block) {
      if (start >= 0 && end > start && end <= node.content.size) {
        range = { from: pos + 1 + start, to: pos + 1 + end }
      }
    }
    index++
    return false
  })
  return range
}
