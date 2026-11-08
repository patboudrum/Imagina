import type { SearchGroup, SearchHit } from '@shared/search'
import { useCartableStore } from '@renderer/store/cartable-store'
import { flatHits, useSearchStore } from '@renderer/store/search-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useResearchStore } from '@renderer/store/research-store'
import { useUiStore } from '@renderer/store/ui-store'
import { useWorldStore } from '@renderer/store/world-store'

/** Ouvre un résultat : la scène (curseur sur l'occurrence), la fiche ou le document. */
export function goToHit(group: SearchGroup, hit: SearchHit): void {
  const search = useSearchStore.getState()
  search.setCurrent({ target: group.target, id: group.id, key: hit.key })
  if (group.target === 'node') {
    useProjectStore.getState().selectNode(group.id)
    useCartableStore.getState().setView('write')
    useUiStore.getState().setSection('cartable')
    if (hit.field !== 'text') {
      useUiStore.setState({ inspectorOpen: true }) // titre, synopsis, notes : dans l'inspecteur
    } else {
      search.requestReveal({
        nodeId: group.id,
        block: hit.block,
        start: hit.start,
        end: hit.end
      })
    }
  } else if (group.target === 'entity') {
    useWorldStore.getState().openEntity(group.id)
  } else {
    useResearchStore.getState().openItem(group.id)
  }
}

/** Passe à l'occurrence suivante (`1`) ou précédente (`-1`), en boucle. */
export function stepHit(direction: 1 | -1): boolean {
  const { results, current } = useSearchStore.getState()
  const hits = flatHits(results)
  if (hits.length === 0) return false
  const at = current
    ? hits.findIndex(
        (h) =>
          h.group.target === current.target &&
          h.group.id === current.id &&
          h.hit.key === current.key
      )
    : -1
  const next =
    at === -1
      ? direction === 1
        ? 0
        : hits.length - 1
      : (at + direction + hits.length) % hits.length
  const target = hits[next]
  if (!target) return false
  goToHit(target.group, target.hit)
  return true
}
