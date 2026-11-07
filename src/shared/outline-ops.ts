import { canBeChildOf, type NodeKind } from './project'

/** Ce dont les règles de structure ont besoin : aucun contenu, aucune dépendance. */
export interface TreeNode {
  id: number
  parentId: number | null
  kind: NodeKind
  position: number
  trashed: boolean
}

export type DropZone = 'before' | 'after' | 'inside'

function compare(a: TreeNode, b: TreeNode): number {
  return a.position - b.position || a.id - b.id
}

/** Enfants directs non supprimés, dans l'ordre du plan. */
export function childrenOf<T extends TreeNode>(nodes: readonly T[], parentId: number | null): T[] {
  return nodes.filter((n) => !n.trashed && n.parentId === parentId).sort(compare)
}

/** Vrai si `id` est `ancestorId` lui-même ou l'un de ses descendants (corbeille comprise). */
export function isSelfOrDescendant(
  nodes: readonly TreeNode[],
  ancestorId: number,
  id: number
): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  let current: number | null = id
  const seen = new Set<number>()
  while (current !== null && !seen.has(current)) {
    if (current === ancestorId) return true
    seen.add(current)
    current = byId.get(current)?.parentId ?? null
  }
  return false
}

/** Tous les descendants d'un élément (lui-même exclu), corbeille comprise. */
export function descendantsOf<T extends TreeNode>(nodes: readonly T[], id: number): T[] {
  const byParent = new Map<number | null, T[]>()
  for (const n of nodes) {
    const list = byParent.get(n.parentId) ?? []
    list.push(n)
    byParent.set(n.parentId, list)
  }
  const result: T[] = []
  const walk = (parentId: number): void => {
    for (const child of byParent.get(parentId) ?? []) {
      result.push(child)
      walk(child.id)
    }
  }
  walk(id)
  return result
}

/**
 * Peut-on placer `id` sous `parentId` (null = racine) ? La hiérarchie doit être respectée, la
 * cible ne doit pas être supprimée, ni l'élément lui-même ni l'un de ses descendants.
 */
export function canMove(nodes: readonly TreeNode[], id: number, parentId: number | null): boolean {
  const node = nodes.find((n) => n.id === id)
  if (!node || node.trashed) return false
  let parentKind: NodeKind | null = null
  if (parentId !== null) {
    const parent = nodes.find((n) => n.id === parentId)
    if (!parent || parent.trashed) return false
    if (isSelfOrDescendant(nodes, id, parentId)) return false
    parentKind = parent.kind
  }
  return canBeChildOf(node.kind, parentKind)
}

/**
 * Traduit un dépôt (glisser-déposer) en destination : nouveau parent et rang FINAL parmi ses
 * enfants (une fois l'élément déplacé). Retourne null si le dépôt est impossible.
 */
export function resolveDrop(
  nodes: readonly TreeNode[],
  dragId: number,
  targetId: number,
  zone: DropZone
): { parentId: number | null; index: number } | null {
  if (dragId === targetId) return null
  const target = nodes.find((n) => n.id === targetId)
  if (!target || target.trashed) return null

  if (zone === 'inside') {
    if (!canMove(nodes, dragId, targetId)) return null
    const siblings = childrenOf(nodes, targetId).filter((n) => n.id !== dragId)
    return { parentId: targetId, index: siblings.length }
  }

  const parentId = target.parentId
  if (!canMove(nodes, dragId, parentId)) return null
  const siblings = childrenOf(nodes, parentId).filter((n) => n.id !== dragId)
  const at = siblings.findIndex((n) => n.id === targetId)
  if (at < 0) return null
  return { parentId, index: zone === 'before' ? at : at + 1 }
}

/**
 * Nouvel ordre des identifiants d'un parent après insertion de `id` au rang `index`
 * (rang final, borné). `ids` est l'ordre actuel des enfants non supprimés.
 */
export function insertAt(ids: readonly number[], id: number, index: number): number[] {
  const rest = ids.filter((x) => x !== id)
  const at = Math.max(0, Math.min(index, rest.length))
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}

/**
 * Déplacements « au clavier » : monter, descendre, indenter (devenir enfant du frère précédent),
 * désindenter (devenir frère de son parent). Retourne la destination ou null si impossible.
 */
export type MoveDirection = 'up' | 'down' | 'indent' | 'outdent'

export function resolveStep(
  nodes: readonly TreeNode[],
  id: number,
  direction: MoveDirection
): { parentId: number | null; index: number } | null {
  const node = nodes.find((n) => n.id === id)
  if (!node || node.trashed) return null
  const siblings = childrenOf(nodes, node.parentId)
  const at = siblings.findIndex((n) => n.id === id)
  if (at < 0) return null

  switch (direction) {
    case 'up':
      return at > 0 ? { parentId: node.parentId, index: at - 1 } : null
    case 'down':
      return at < siblings.length - 1 ? { parentId: node.parentId, index: at + 1 } : null
    case 'indent': {
      // Se range à la fin du frère précédent, à condition que la hiérarchie le permette.
      for (let i = at - 1; i >= 0; i--) {
        const candidate = siblings[i]
        if (candidate && canMove(nodes, id, candidate.id)) {
          return { parentId: candidate.id, index: childrenOf(nodes, candidate.id).length }
        }
      }
      return null
    }
    case 'outdent': {
      if (node.parentId === null) return null
      const parent = nodes.find((n) => n.id === node.parentId)
      if (!parent || !canMove(nodes, id, parent.parentId)) return null
      const parentSiblings = childrenOf(nodes, parent.parentId)
      const parentAt = parentSiblings.findIndex((n) => n.id === parent.id)
      return { parentId: parent.parentId, index: parentAt + 1 }
    }
  }
}
