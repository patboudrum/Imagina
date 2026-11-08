import { foldForSearch, type EntitySummary, type WorldCategory } from '@shared/world'

/** Une ligne de la liste du Monde. */
export interface ListRow {
  entity: EntitySummary
  depth: number
}

export interface ListGroup {
  category: WorldCategory
  rows: ListRow[]
}

function byName(a: EntitySummary, b: EntitySummary): number {
  return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }) || a.id - b.id
}

/** La saisie correspond-elle au nom, à un surnom ou au rôle/type de la fiche ? */
export function matchesQuery(entity: EntitySummary, query: string): boolean {
  const needle = foldForSearch(query.trim())
  if (needle === '') return true
  return [entity.name, ...entity.aliases, entity.summary].some((text) =>
    foldForSearch(text).includes(needle)
  )
}

/**
 * Fiches actives regroupées par catégorie. Sans recherche, une fiche dont le lieu englobant
 * est de la même catégorie s'affiche sous lui (indentée) ; avec une recherche, la liste est plate.
 */
export function buildGroups(
  categories: readonly WorldCategory[],
  entities: readonly EntitySummary[],
  options: { query: string; categoryFilter: number | null }
): ListGroup[] {
  const flat = options.query.trim() !== ''
  const groups: ListGroup[] = []
  for (const category of categories) {
    if (options.categoryFilter !== null && options.categoryFilter !== category.id) continue
    const members = entities
      .filter((e) => e.categoryId === category.id && !e.trashed && matchesQuery(e, options.query))
      .sort(byName)
    const rows: ListRow[] = []
    if (flat) {
      for (const entity of members) rows.push({ entity, depth: 0 })
    } else {
      const ids = new Set(members.map((e) => e.id))
      const children = new Map<number, EntitySummary[]>()
      const roots: EntitySummary[] = []
      for (const entity of members) {
        if (entity.parentId !== null && ids.has(entity.parentId)) {
          children.set(entity.parentId, [...(children.get(entity.parentId) ?? []), entity])
        } else roots.push(entity)
      }
      const visit = (entity: EntitySummary, depth: number): void => {
        rows.push({ entity, depth })
        for (const child of children.get(entity.id) ?? []) visit(child, depth + 1)
      }
      for (const root of roots) visit(root, 0)
    }
    groups.push({ category, rows })
  }
  return groups
}
