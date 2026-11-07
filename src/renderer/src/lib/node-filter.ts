import type { NodeKind, NodeSummary, ProjectStatus, ProjectTag } from '@shared/project'
import { normalize } from './normalize'

/** Filtres de la vue « Plan » et des cartes. Un filtre vide ne retient rien de particulier. */
export interface NodeFilter {
  /** Texte cherché dans le titre, le synopsis, le point de vue et le lieu. */
  text: string
  /** Statuts retenus (`null` = « sans statut »). Vide = tous. */
  statusIds: (number | null)[]
  /** Étiquettes : l'élément doit les porter toutes. */
  tagIds: number[]
  pov: string
  location: string
  kind: NodeKind | null
}

export const EMPTY_FILTER: NodeFilter = {
  text: '',
  statusIds: [],
  tagIds: [],
  pov: '',
  location: '',
  kind: null
}

export function isFilterActive(f: NodeFilter): boolean {
  return (
    f.text.trim() !== '' ||
    f.statusIds.length > 0 ||
    f.tagIds.length > 0 ||
    f.pov !== '' ||
    f.location !== '' ||
    f.kind !== null
  )
}

export function matchesFilter(node: NodeSummary, f: NodeFilter): boolean {
  if (f.kind !== null && node.kind !== f.kind) return false
  if (f.statusIds.length > 0 && !f.statusIds.includes(node.statusId)) return false
  if (f.tagIds.length > 0 && !f.tagIds.every((id) => node.tagIds.includes(id))) return false
  if (f.pov !== '' && normalize(node.pov) !== normalize(f.pov)) return false
  if (f.location !== '' && normalize(node.location) !== normalize(f.location)) return false
  const words = normalize(f.text).split(/\s+/).filter(Boolean)
  if (words.length > 0) {
    const haystack = normalize(`${node.title} ${node.synopsis} ${node.pov} ${node.location}`)
    if (!words.every((w) => haystack.includes(w))) return false
  }
  return true
}

export function filterNodes(nodes: readonly NodeSummary[], f: NodeFilter): NodeSummary[] {
  return nodes.filter((n) => matchesFilter(n, f))
}

export type GroupBy = 'none' | 'status' | 'tag' | 'pov' | 'location'
export const GROUP_BY_OPTIONS: readonly GroupBy[] = ['none', 'status', 'tag', 'pov', 'location']

export function isGroupBy(value: unknown): value is GroupBy {
  return typeof value === 'string' && (GROUP_BY_OPTIONS as readonly string[]).includes(value)
}

export interface NodeGroup {
  /** Clé stable (rendu React). */
  key: string
  /** Texte du groupe ; null = groupe « sans valeur » (à traduire par l'interface). */
  label: string | null
  color: string | null
  nodes: NodeSummary[]
}

/**
 * Regroupe des éléments. L'ordre des groupes suit celui des statuts / étiquettes, puis l'ordre
 * alphabétique pour les valeurs libres ; « sans valeur » est toujours en dernier. Une étiquette
 * multiple place l'élément dans chacun de ses groupes.
 */
export function groupNodes(
  nodes: readonly NodeSummary[],
  groupBy: GroupBy,
  statuses: readonly ProjectStatus[],
  tags: readonly ProjectTag[]
): NodeGroup[] {
  if (groupBy === 'none') return [{ key: 'all', label: null, color: null, nodes: [...nodes] }]

  const groups = new Map<string, NodeGroup>()
  const add = (
    key: string,
    label: string | null,
    color: string | null,
    node: NodeSummary
  ): void => {
    const group = groups.get(key) ?? { key, label, color, nodes: [] }
    group.nodes.push(node)
    groups.set(key, group)
  }

  for (const node of nodes) {
    if (groupBy === 'status') {
      const status = statuses.find((s) => s.id === node.statusId)
      if (status) add(`s${status.id}`, status.name, status.color, node)
      else add('none', null, null, node)
    } else if (groupBy === 'tag') {
      const own = tags.filter((t) => node.tagIds.includes(t.id))
      if (own.length === 0) add('none', null, null, node)
      for (const tag of own) add(`t${tag.id}`, tag.name, tag.color, node)
    } else {
      const value = (groupBy === 'pov' ? node.pov : node.location).trim()
      if (value === '') add('none', null, null, node)
      else add(`v${normalize(value)}`, value, null, node)
    }
  }

  const rank = (g: NodeGroup): number => {
    if (g.key === 'none') return Number.MAX_SAFE_INTEGER
    if (groupBy === 'status') return statuses.findIndex((s) => `s${s.id}` === g.key)
    if (groupBy === 'tag') return tags.findIndex((t) => `t${t.id}` === g.key)
    return 0
  }
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || (a.label ?? '').localeCompare(b.label ?? '', 'fr')
  )
}

/** Valeurs distinctes d'un champ libre (point de vue, lieu), triées, pour les listes de choix. */
export function distinctValues(nodes: readonly NodeSummary[], field: 'pov' | 'location'): string[] {
  const seen = new Map<string, string>()
  for (const n of nodes) {
    const v = n[field].trim()
    if (v !== '' && !seen.has(normalize(v))) seen.set(normalize(v), v)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'fr'))
}
