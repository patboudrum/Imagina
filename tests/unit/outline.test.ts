import { describe, expect, it } from 'vitest'
import {
  ancestorsOf,
  buildOutline,
  countDescendants,
  neighborAfterRemoval,
  nextDefaultTitle,
  nextSibling,
  resolveCreateTarget,
  subtreeWords,
  totalWords,
  trashRoots
} from '@renderer/lib/outline'
import { makeNode } from './fixtures'

const node = makeNode

describe('plan du manuscrit', () => {
  it('aplatit en ordre de lecture avec la profondeur', () => {
    const nodes = [
      node(3, 'scene', 2, 0),
      node(2, 'chapter', 1, 1),
      node(1, 'part', null, 0),
      node(4, 'chapter', 1, 0),
      node(5, 'scene', null, 1)
    ]
    expect(buildOutline(nodes).map((i) => [i.node.id, i.depth])).toEqual([
      [1, 0],
      [4, 1],
      [2, 1],
      [3, 2],
      [5, 0]
    ])
  })

  it('exclut la corbeille et ses descendants, ignore les orphelins', () => {
    const nodes = [
      node(1, 'chapter', null, 0, { trashed: true }),
      node(2, 'scene', 1, 0),
      node(3, 'scene', 99, 0),
      node(4, 'chapter', null, 1)
    ]
    expect(buildOutline(nodes).map((i) => i.node.id)).toEqual([4])
  })

  it('totalise les mots hors corbeille', () => {
    expect(
      totalWords([
        node(1, 'scene', null, 0, { wordCount: 10 }),
        node(2, 'scene', null, 1, { wordCount: 5, trashed: true })
      ])
    ).toBe(10)
  })
})

describe('plan : repli, totaux, corbeille', () => {
  const nodes = [
    node(1, 'part', null, 0),
    node(2, 'chapter', 1, 0),
    node(3, 'scene', 2, 0, { wordCount: 100 }),
    node(4, 'scene', 2, 1, { wordCount: 50 }),
    node(5, 'chapter', 1, 1),
    node(6, 'scene', null, 1, { wordCount: 7 })
  ]

  it('omet les descendants d’un élément replié et signale ceux qui ont des enfants', () => {
    const items = buildOutline(nodes, new Set([2]))
    expect(items.map((i) => i.node.id)).toEqual([1, 2, 5, 6])
    expect(items.find((i) => i.node.id === 2)?.hasChildren).toBe(true)
    expect(items.find((i) => i.node.id === 5)?.hasChildren).toBe(false)
  })

  it('totalise les mots descendants compris', () => {
    const words = subtreeWords(nodes)
    expect(words.get(3)).toBe(100)
    expect(words.get(2)).toBe(150)
    expect(words.get(1)).toBe(150)
    expect(words.get(6)).toBe(7)
  })

  it('ne totalise pas la corbeille', () => {
    const withTrash = nodes.map((n) => (n.id === 4 ? { ...n, trashed: true } : n))
    expect(subtreeWords(withTrash).get(2)).toBe(100)
  })

  it('ne liste en corbeille que les racines des éléments supprimés', () => {
    const trashed = nodes.map((n) =>
      n.id === 2 || n.id === 3 || n.id === 4 ? { ...n, trashed: true } : n
    )
    expect(trashRoots(trashed).map((n) => n.id)).toEqual([2])
    // Une scène supprimée seule dans un chapitre actif est sa propre racine.
    const lone = nodes.map((n) => (n.id === 4 ? { ...n, trashed: true } : n))
    expect(trashRoots(lone).map((n) => n.id)).toEqual([4])
  })

  it('compte le contenu d’un élément', () => {
    expect(countDescendants(nodes, 1)).toBe(4)
    expect(countDescendants(nodes, 2)).toBe(2)
    expect(countDescendants(nodes, 6)).toBe(0)
  })

  it('donne la chaîne des ancêtres et le suivant', () => {
    expect(ancestorsOf(nodes, 3).map((n) => n.id)).toEqual([1, 2])
    expect(ancestorsOf(nodes, 1)).toEqual([])
    expect(nextSibling(nodes, 3)?.id).toBe(4)
    expect(nextSibling(nodes, 4)).toBeUndefined()
  })

  it('choisit l’élément à sélectionner après une suppression', () => {
    expect(neighborAfterRemoval(nodes, 3)).toBe(4) // le suivant
    expect(neighborAfterRemoval(nodes, 4)).toBe(3) // sinon le précédent
    expect(neighborAfterRemoval(nodes, 5)).toBe(2)
    const alone = [node(1, 'chapter', null, 0), node(2, 'scene', 1, 0)]
    expect(neighborAfterRemoval(alone, 2)).toBe(1) // sinon le parent
    expect(neighborAfterRemoval(alone, 99)).toBeNull()
  })
})

describe('où créer un nouvel élément', () => {
  const nodes = [
    node(1, 'part', null, 0),
    node(2, 'chapter', 1, 0),
    node(3, 'scene', 2, 0),
    node(4, 'chapter', 1, 1),
    node(5, 'scene', null, 1)
  ]

  it('sans sélection : à la fin de la racine', () => {
    expect(resolveCreateTarget(nodes, null, 'scene')).toEqual({ parentId: null })
    expect(resolveCreateTarget(nodes, null, 'part')).toEqual({ parentId: null })
  })

  it('une scène va dans le chapitre sélectionné, ou juste après la scène sélectionnée', () => {
    expect(resolveCreateTarget(nodes, 2, 'scene')).toEqual({ parentId: 2 })
    expect(resolveCreateTarget(nodes, 3, 'scene')).toEqual({ parentId: 2, index: 1 })
    expect(resolveCreateTarget(nodes, 5, 'scene')).toEqual({ parentId: null, index: 2 })
  })

  it('une scène sur une partie va dans son dernier chapitre', () => {
    expect(resolveCreateTarget(nodes, 1, 'scene')).toEqual({ parentId: 4 })
  })

  it('un chapitre va dans la partie sélectionnée ou après le chapitre courant', () => {
    expect(resolveCreateTarget(nodes, 1, 'chapter')).toEqual({ parentId: 1 })
    expect(resolveCreateTarget(nodes, 2, 'chapter')).toEqual({ parentId: 1, index: 1 })
    expect(resolveCreateTarget(nodes, 3, 'chapter')).toEqual({ parentId: 1, index: 1 })
    expect(resolveCreateTarget(nodes, 5, 'chapter')).toEqual({ parentId: null, index: 2 })
  })

  it('une partie va après la partie qui contient la sélection', () => {
    expect(resolveCreateTarget(nodes, 3, 'part')).toEqual({ parentId: null, index: 1 })
    expect(resolveCreateTarget(nodes, 1, 'part')).toEqual({ parentId: null, index: 1 })
  })

  it('ignore une sélection supprimée', () => {
    const trashed = nodes.map((n) => (n.id === 3 ? { ...n, trashed: true } : n))
    expect(resolveCreateTarget(trashed, 3, 'scene')).toEqual({ parentId: null })
  })
})

describe('titres par défaut', () => {
  const scene = (id: number, parentId: number | null, title: string, trashed = false) =>
    makeNode(id, 'scene', parentId, id, { title, trashed })
  const make = (n: number): string => `Scène ${n}`

  it('les scènes sont numérotées dans leur chapitre : chaque chapitre recommence à 1', () => {
    const nodes = [
      makeNode(1, 'chapter', null, 0, { title: 'Chapitre 1' }),
      makeNode(2, 'chapter', null, 1, { title: 'Chapitre 2' }),
      scene(3, 1, 'Scène 1'),
      scene(4, 1, 'Scène 2')
    ]
    expect(nextDefaultTitle(nodes, 'scene', 1, make)).toBe('Scène 3')
    expect(nextDefaultTitle(nodes, 'scene', 2, make)).toBe('Scène 1')
  })

  it('ne crée pas de doublon après une suppression ou un renommage', () => {
    const nodes = [
      scene(1, null, 'Scène 1'),
      scene(2, null, 'Scène 3'),
      scene(3, null, 'Scène 2', true)
    ]
    expect(nextDefaultTitle(nodes, 'scene', null, make)).toBe('Scène 4')
  })

  it('chapitres et parties sont numérotés dans tout le manuscrit', () => {
    const nodes = [
      makeNode(1, 'part', null, 0),
      makeNode(2, 'chapter', 1, 0, { title: 'Chapitre 1' }),
      makeNode(3, 'part', null, 1),
      makeNode(4, 'chapter', 3, 0, { title: 'Chapitre 2' })
    ]
    expect(nextDefaultTitle(nodes, 'chapter', 3, (n) => `Chapitre ${n}`)).toBe('Chapitre 3')
  })
})

describe('titres par défaut avec des titres renommés', () => {
  const chapter = (id: number, title: string, trashed = false) =>
    makeNode(id, 'chapter', null, id, { title, trashed })
  const make = (n: number): string => `Chapitre ${n}`

  it('un prologue ne décale pas la numérotation', () => {
    expect(nextDefaultTitle([chapter(1, 'Prologue')], 'chapter', null, make)).toBe('Chapitre 1')
    const nodes = [chapter(1, 'Prologue'), chapter(2, 'Chapitre 1'), chapter(3, 'Chapitre 2')]
    expect(nextDefaultTitle(nodes, 'chapter', null, make)).toBe('Chapitre 3')
  })

  it('ignore les titres qui ressemblent sans correspondre et les éléments à la corbeille', () => {
    const nodes = [
      chapter(1, 'Chapitre 4 : le retour'),
      chapter(2, 'Chapitre 12', true),
      chapter(3, 'Chapitre 2')
    ]
    expect(nextDefaultTitle(nodes, 'chapter', null, make)).toBe('Chapitre 3')
  })
})
