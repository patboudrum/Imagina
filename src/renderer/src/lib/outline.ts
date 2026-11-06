import type { NodeSummary } from '@shared/project'

export interface OutlineItem {
  node: NodeSummary
  depth: number
}

/**
 * Aplatit le plan en ordre de lecture (parcours en profondeur, frères triés par position),
 * sans les éléments à la corbeille ni leurs descendants. Les orphelins sont ignorés.
 */
export function buildOutline(nodes: readonly NodeSummary[]): OutlineItem[] {
  const children = new Map<number | null, NodeSummary[]>()
  for (const node of nodes) {
    if (node.trashed) continue
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }
  const result: OutlineItem[] = []
  const visit = (parentId: number | null, depth: number): void => {
    const list = (children.get(parentId) ?? []).sort(
      (a, b) => a.position - b.position || a.id - b.id
    )
    for (const node of list) {
      result.push({ node, depth })
      visit(node.id, depth + 1)
    }
  }
  visit(null, 0)
  return result
}

/** Nombre de mots du manuscrit (hors corbeille). */
export function totalWords(nodes: readonly NodeSummary[]): number {
  return nodes.reduce((sum, n) => (n.trashed ? sum : sum + n.wordCount), 0)
}
