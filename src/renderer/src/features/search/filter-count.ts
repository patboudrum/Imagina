import type { SearchFilters } from '@shared/search'

/** Nombre de filtres actifs (affiché sur le bouton « Filtres »). */
export function activeFilterCount(f: SearchFilters): number {
  return (
    (f.statusIds.length > 0 ? 1 : 0) +
    (f.tagIds.length > 0 ? 1 : 0) +
    (f.pov !== '' ? 1 : 0) +
    (f.location !== '' ? 1 : 0) +
    (f.entityIds.length > 0 ? 1 : 0) +
    (f.modifiedFrom !== null || f.modifiedTo !== null ? 1 : 0) +
    (f.underNodeId !== null ? 1 : 0) +
    (f.excludedNodeIds.length > 0 ? 1 : 0)
  )
}
