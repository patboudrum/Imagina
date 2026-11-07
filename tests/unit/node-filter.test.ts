import { describe, expect, it } from 'vitest'
import type { ProjectStatus, ProjectTag } from '@shared/project'
import {
  distinctValues,
  EMPTY_FILTER,
  filterNodes,
  groupNodes,
  isFilterActive,
  isGroupBy
} from '@renderer/lib/node-filter'
import { makeNode } from './fixtures'

const statuses: ProjectStatus[] = [
  { id: 1, name: 'Idée', color: '#111111', position: 0 },
  { id: 2, name: 'Terminé', color: '#222222', position: 1 }
]
const tags: ProjectTag[] = [
  { id: 10, name: 'Intrigue', color: '#aaaaaa' },
  { id: 11, name: 'Humour', color: '#bbbbbb' }
]

const nodes = [
  makeNode(1, 'chapter', null, 0, { title: 'Arrivée', pov: 'Mara', statusId: 1 }),
  makeNode(2, 'scene', 1, 0, {
    title: 'Le port',
    synopsis: 'Une tempête éclate',
    pov: 'mara',
    location: 'Aval',
    statusId: 2,
    tagIds: [10, 11]
  }),
  makeNode(3, 'scene', 1, 1, { title: 'La forêt', pov: 'Joris', location: 'Bois', tagIds: [10] })
]

describe('filtres', () => {
  it('un filtre vide est inactif et garde tout', () => {
    expect(isFilterActive(EMPTY_FILTER)).toBe(false)
    expect(filterNodes(nodes, EMPTY_FILTER)).toHaveLength(3)
  })

  it('cherche dans titre, synopsis, point de vue et lieu sans tenir compte des accents ni de la casse', () => {
    expect(filterNodes(nodes, { ...EMPTY_FILTER, text: 'TEMPETE' }).map((n) => n.id)).toEqual([2])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, text: 'foret' }).map((n) => n.id)).toEqual([3])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, text: 'joris bois' }).map((n) => n.id)).toEqual([
      3
    ])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, text: 'zzz' })).toEqual([])
  })

  it('filtre par statut, y compris « sans statut »', () => {
    expect(filterNodes(nodes, { ...EMPTY_FILTER, statusIds: [2] }).map((n) => n.id)).toEqual([2])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, statusIds: [null] }).map((n) => n.id)).toEqual([3])
  })

  it('filtre par étiquettes : l’élément doit toutes les porter', () => {
    expect(filterNodes(nodes, { ...EMPTY_FILTER, tagIds: [10] }).map((n) => n.id)).toEqual([2, 3])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, tagIds: [10, 11] }).map((n) => n.id)).toEqual([2])
  })

  it('filtre par point de vue (casse ignorée), lieu et type', () => {
    expect(filterNodes(nodes, { ...EMPTY_FILTER, pov: 'Mara' }).map((n) => n.id)).toEqual([1, 2])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, location: 'Bois' }).map((n) => n.id)).toEqual([3])
    expect(filterNodes(nodes, { ...EMPTY_FILTER, kind: 'chapter' }).map((n) => n.id)).toEqual([1])
  })

  it('combine les critères', () => {
    const f = { ...EMPTY_FILTER, kind: 'scene' as const, tagIds: [10], pov: 'Joris' }
    expect(filterNodes(nodes, f).map((n) => n.id)).toEqual([3])
    expect(isFilterActive(f)).toBe(true)
  })
})

describe('regroupement', () => {
  it('ne regroupe pas par défaut', () => {
    const groups = groupNodes(nodes, 'none', statuses, tags)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.nodes).toHaveLength(3)
  })

  it('regroupe par statut dans l’ordre des statuts, « sans statut » en dernier', () => {
    const groups = groupNodes(nodes, 'status', statuses, tags)
    expect(groups.map((g) => g.label)).toEqual(['Idée', 'Terminé', null])
    expect(groups[2]?.nodes.map((n) => n.id)).toEqual([3])
    expect(groups[0]?.color).toBe('#111111')
  })

  it('une scène à plusieurs étiquettes apparaît dans chaque groupe', () => {
    const groups = groupNodes(nodes, 'tag', statuses, tags)
    expect(groups.map((g) => [g.label, g.nodes.map((n) => n.id)])).toEqual([
      ['Intrigue', [2, 3]],
      ['Humour', [2]],
      [null, [1]]
    ])
  })

  it('regroupe un champ libre sans distinguer la casse', () => {
    const groups = groupNodes(nodes, 'pov', statuses, tags)
    expect(groups.map((g) => g.label)).toEqual(['Joris', 'Mara'])
    const mara = groups.find((g) => g.label === 'Mara')
    expect(mara?.nodes.map((n) => n.id)).toEqual([1, 2])
  })

  it('liste les valeurs distinctes, triées', () => {
    expect(distinctValues(nodes, 'pov')).toEqual(['Joris', 'Mara'])
    expect(distinctValues(nodes, 'location')).toEqual(['Aval', 'Bois'])
  })

  it('valide le mode de regroupement', () => {
    expect(isGroupBy('status')).toBe(true)
    expect(isGroupBy('autre')).toBe(false)
  })
})
