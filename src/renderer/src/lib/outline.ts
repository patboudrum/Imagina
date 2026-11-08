import { childrenOf, type TreeNode } from '@shared/outline-ops'
import type { NodeKind, NodeSummary } from '@shared/project'

export interface OutlineItem {
  node: NodeSummary
  depth: number
  hasChildren: boolean
}

/**
 * Aplatit le plan en ordre de lecture (parcours en profondeur, frères triés par position),
 * sans les éléments à la corbeille ni leurs descendants. Les orphelins sont ignorés.
 * Les descendants d'un élément « replié » sont omis.
 */
export function buildOutline(
  nodes: readonly NodeSummary[],
  collapsed: ReadonlySet<number> = new Set()
): OutlineItem[] {
  const result: OutlineItem[] = []
  const visit = (parentId: number | null, depth: number): void => {
    for (const node of childrenOf(nodes, parentId)) {
      const hasChildren = childrenOf(nodes, node.id).length > 0
      result.push({ node, depth, hasChildren })
      if (!collapsed.has(node.id)) visit(node.id, depth + 1)
    }
  }
  visit(null, 0)
  return result
}

/** Nombre de mots du manuscrit (hors corbeille). */
export function totalWords(nodes: readonly NodeSummary[]): number {
  return nodes.reduce((sum, n) => (n.trashed ? sum : sum + n.wordCount), 0)
}

/** Mots de chaque élément, descendants compris (un chapitre = la somme de ses scènes). */
export function subtreeWords(nodes: readonly NodeSummary[]): Map<number, number> {
  const totals = new Map<number, number>()
  const visit = (node: NodeSummary): number => {
    let sum = node.wordCount
    for (const child of childrenOf(nodes, node.id)) sum += visit(child)
    totals.set(node.id, sum)
    return sum
  }
  for (const root of childrenOf(nodes, null)) visit(root)
  return totals
}

/** Racines de la corbeille : éléments supprimés dont le parent n'est pas lui-même à la corbeille. */
export function trashRoots(nodes: readonly NodeSummary[]): NodeSummary[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return nodes
    .filter((n) => {
      if (!n.trashed) return false
      const parent = n.parentId === null ? undefined : byId.get(n.parentId)
      return !parent?.trashed
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id)
}

/** Nombre d'éléments contenus dans un élément (lui exclu), corbeille exclue. */
export function countDescendants(nodes: readonly TreeNode[], id: number): number {
  let count = 0
  for (const child of childrenOf(nodes, id)) count += 1 + countDescendants(nodes, child.id)
  return count
}

/** Chaîne des ancêtres, du plus lointain au plus proche (l'élément lui-même exclu). */
export function ancestorsOf(nodes: readonly NodeSummary[], id: number): NodeSummary[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const chain: NodeSummary[] = []
  const seen = new Set<number>()
  let current = byId.get(id)?.parentId ?? null
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    const parent = byId.get(current)
    if (!parent) break
    chain.unshift(parent)
    current = parent.parentId
  }
  return chain
}

/** Élément suivant du même parent (hors corbeille), s'il existe. */
export function nextSibling(nodes: readonly NodeSummary[], id: number): NodeSummary | undefined {
  const node = nodes.find((n) => n.id === id)
  if (!node) return undefined
  const siblings = childrenOf(nodes, node.parentId)
  return siblings[siblings.findIndex((n) => n.id === id) + 1]
}

/**
 * Élément à sélectionner quand `id` disparaît du plan (corbeille) : son suivant, sinon son
 * précédent, sinon son parent.
 */
export function neighborAfterRemoval(nodes: readonly NodeSummary[], id: number): number | null {
  const node = nodes.find((n) => n.id === id)
  if (!node) return null
  const siblings = childrenOf(nodes, node.parentId)
  const at = siblings.findIndex((n) => n.id === id)
  return siblings[at + 1]?.id ?? siblings[at - 1]?.id ?? node.parentId
}

/**
 * Où placer un nouvel élément selon la sélection : dans le conteneur sélectionné (à la fin), ou
 * juste après l'élément sélectionné. `index` absent = à la fin du parent.
 */
export function resolveCreateTarget(
  nodes: readonly NodeSummary[],
  selectedId: number | null,
  kind: NodeKind
): { parentId: number | null; index?: number } {
  const selected = nodes.find((n) => n.id === selectedId && !n.trashed)
  if (!selected) return { parentId: null }

  /** Juste après `node` parmi ses frères. */
  const after = (node: NodeSummary): { parentId: number | null; index: number } => ({
    parentId: node.parentId,
    index: childrenOf(nodes, node.parentId).findIndex((n) => n.id === node.id) + 1
  })
  const chain = [...ancestorsOf(nodes, selected.id), selected]

  switch (kind) {
    case 'part': {
      const root = chain[0]
      return root ? after(root) : { parentId: null }
    }
    case 'chapter': {
      if (selected.kind === 'part') return { parentId: selected.id }
      const chapter = chain.find((n) => n.kind === 'chapter')
      return after(chapter ?? selected)
    }
    case 'scene': {
      if (selected.kind === 'chapter') return { parentId: selected.id }
      if (selected.kind === 'scene') return after(selected)
      const lastChapter = childrenOf(nodes, selected.id)
        .filter((n) => n.kind === 'chapter')
        .at(-1)
      return lastChapter ? { parentId: lastChapter.id } : { parentId: null }
    }
  }
}

/**
 * Titre par défaut d'un nouvel élément (« Scène 2 »…). Les scènes sont numérotées **dans leur
 * conteneur** (chaque chapitre recommence à « Scène 1 ») ; parties et chapitres le sont dans
 * tout le manuscrit. Le numéro suit le plus grand numéro déjà porté par un titre par défaut de
 * la série : un « Prologue » ou un « Épilogue » (titre renommé) ne décale donc pas la
 * numérotation — après un prologue, le premier chapitre ajouté est « Chapitre 1 ».
 */
export function nextDefaultTitle(
  nodes: readonly NodeSummary[],
  kind: NodeKind,
  parentId: number | null,
  makeTitle: (n: number) => string
): string {
  const probe = 987654321
  const [prefix = '', suffix = ''] = makeTitle(probe).split(String(probe))
  let highest = 0
  for (const node of nodes) {
    if (node.kind !== kind || node.trashed) continue
    if (kind === 'scene' && node.parentId !== parentId) continue
    const { title } = node
    if (!title.startsWith(prefix) || !title.endsWith(suffix)) continue
    const digits = title.slice(prefix.length, title.length - suffix.length)
    if (/^\d{1,9}$/.test(digits)) highest = Math.max(highest, Number(digits))
  }
  return makeTitle(highest + 1)
}
