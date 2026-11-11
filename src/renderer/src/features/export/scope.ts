import type { ExportScope } from '@shared/export'
import type { NodeSummary } from '@shared/project'

/** Sélection d'un périmètre d'export (logique pure, testée seule). */

function childrenMap(nodes: readonly NodeSummary[]): Map<number | null, NodeSummary[]> {
  const map = new Map<number | null, NodeSummary[]>()
  for (const n of nodes) {
    if (n.trashed) continue
    const list = map.get(n.parentId) ?? []
    list.push(n)
    map.set(n.parentId, list)
  }
  for (const list of map.values()) list.sort((a, b) => a.position - b.position || a.id - b.id)
  return map
}

/** Scènes (hors corbeille) dans un élément, lui compris. */
export function scenesUnder(nodes: readonly NodeSummary[], id: number): number[] {
  const kids = childrenMap(nodes)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out: number[] = []
  const visit = (node: NodeSummary): void => {
    if (node.kind === 'scene') out.push(node.id)
    for (const child of kids.get(node.id) ?? []) visit(child)
  }
  const root = byId.get(id)
  if (root && !root.trashed) visit(root)
  return out
}

/** Toutes les scènes retenues par le périmètre (un élément choisi retient tout ce qu'il contient). */
export function selectedScenes(nodes: readonly NodeSummary[], scope: ExportScope): Set<number> {
  const all = nodes.filter((n) => n.kind === 'scene' && !n.trashed).map((n) => n.id)
  if (scope.kind === 'all') return new Set(all)
  const out = new Set<number>()
  for (const id of scope.ids) for (const s of scenesUnder(nodes, id)) out.add(s)
  return out
}

/** Périmètre après avoir coché / décoché ces scènes ; ramené à des identifiants de scènes. */
export function withScenes(
  nodes: readonly NodeSummary[],
  scope: ExportScope,
  ids: readonly number[],
  on: boolean
): ExportScope {
  const current = selectedScenes(nodes, scope)
  for (const id of ids) {
    if (on) current.add(id)
    else current.delete(id)
  }
  return { kind: 'nodes', ids: [...current] }
}

/** État d'une case : cochée, décochée ou partielle. */
export function checkState(
  nodes: readonly NodeSummary[],
  scope: ExportScope,
  id: number
): 'on' | 'off' | 'partial' {
  const scenes = scenesUnder(nodes, id)
  if (scenes.length === 0) return 'off'
  const selected = selectedScenes(nodes, scope)
  const count = scenes.filter((s) => selected.has(s)).length
  return count === 0 ? 'off' : count === scenes.length ? 'on' : 'partial'
}
