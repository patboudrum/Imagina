import { describe, expect, it } from 'vitest'
import {
  canMove,
  childrenOf,
  descendantsOf,
  insertAt,
  isSelfOrDescendant,
  resolveDrop,
  resolveStep,
  type TreeNode
} from '@shared/outline-ops'
import type { NodeKind } from '@shared/project'

function n(
  id: number,
  kind: NodeKind,
  parentId: number | null,
  position: number,
  trashed = false
): TreeNode {
  return { id, kind, parentId, position, trashed }
}

/**
 *  P1 (1)
 *    C1 (2)  S1 (4)  S2 (5)
 *    C2 (3)  S3 (6)
 *  S0 (7) à la racine
 */
const tree: TreeNode[] = [
  n(1, 'part', null, 0),
  n(2, 'chapter', 1, 0),
  n(3, 'chapter', 1, 1),
  n(4, 'scene', 2, 0),
  n(5, 'scene', 2, 1),
  n(6, 'scene', 3, 0),
  n(7, 'scene', null, 1)
]

describe('parcours', () => {
  it('liste les enfants triés, hors corbeille', () => {
    const nodes = [...tree, n(8, 'scene', 2, 2, true)]
    expect(childrenOf(nodes, 2).map((x) => x.id)).toEqual([4, 5])
    expect(childrenOf(nodes, null).map((x) => x.id)).toEqual([1, 7])
  })

  it('trouve descendants et ascendance, y compris en cas de cycle corrompu', () => {
    expect(descendantsOf(tree, 1).map((x) => x.id)).toEqual([2, 4, 5, 3, 6])
    expect(isSelfOrDescendant(tree, 1, 6)).toBe(true)
    expect(isSelfOrDescendant(tree, 2, 6)).toBe(false)
    const cyclic = [n(1, 'chapter', 2, 0), n(2, 'chapter', 1, 0)]
    expect(isSelfOrDescendant(cyclic, 99, 1)).toBe(false)
  })
})

describe('canMove', () => {
  it('respecte la hiérarchie partie > chapitre > scène', () => {
    expect(canMove(tree, 4, 3)).toBe(true) // scène → autre chapitre
    expect(canMove(tree, 4, null)).toBe(true) // scène à la racine
    expect(canMove(tree, 4, 1)).toBe(false) // scène dans une partie
    expect(canMove(tree, 3, null)).toBe(true) // chapitre à la racine
    expect(canMove(tree, 1, 2)).toBe(false) // partie dans un chapitre
    expect(canMove(tree, 7, 7)).toBe(false)
  })

  it('interdit de se placer dans soi-même ou dans la corbeille', () => {
    expect(canMove(tree, 2, 4)).toBe(false)
    expect(canMove([...tree, n(8, 'chapter', null, 2, true)], 4, 8)).toBe(false)
    expect(canMove(tree, 99, null)).toBe(false)
    expect(canMove([n(1, 'scene', null, 0, true)], 1, null)).toBe(false)
  })
})

describe('insertAt', () => {
  it('insère au rang final demandé, borné', () => {
    expect(insertAt([1, 2, 3], 9, 1)).toEqual([1, 9, 2, 3])
    expect(insertAt([1, 2, 3], 1, 2)).toEqual([2, 3, 1])
    expect(insertAt([1, 2, 3], 3, 0)).toEqual([3, 1, 2])
    expect(insertAt([1, 2], 9, 50)).toEqual([1, 2, 9])
    expect(insertAt([1, 2], 9, -4)).toEqual([9, 1, 2])
  })
})

describe('resolveDrop', () => {
  it('avant / après un frère : rang final dans le parent de la cible', () => {
    expect(resolveDrop(tree, 5, 4, 'before')).toEqual({ parentId: 2, index: 0 })
    expect(resolveDrop(tree, 4, 5, 'after')).toEqual({ parentId: 2, index: 1 })
    expect(resolveDrop(tree, 4, 6, 'after')).toEqual({ parentId: 3, index: 1 })
  })

  it('dedans : à la fin des enfants de la cible', () => {
    expect(resolveDrop(tree, 4, 3, 'inside')).toEqual({ parentId: 3, index: 1 })
    expect(resolveDrop(tree, 6, 2, 'inside')).toEqual({ parentId: 2, index: 2 })
  })

  it('refuse les dépôts impossibles', () => {
    expect(resolveDrop(tree, 4, 4, 'before')).toBeNull()
    expect(resolveDrop(tree, 4, 1, 'inside')).toBeNull() // scène dans partie
    expect(resolveDrop(tree, 1, 6, 'after')).toBeNull() // partie dans chapitre
    expect(resolveDrop(tree, 2, 4, 'inside')).toBeNull() // chapitre dans sa propre scène
    expect(resolveDrop(tree, 4, 99, 'before')).toBeNull()
  })

  it('un chapitre déposé à côté d’une scène racine remonte à la racine', () => {
    expect(resolveDrop(tree, 2, 7, 'before')).toEqual({ parentId: null, index: 1 })
  })
})

describe('resolveStep (clavier)', () => {
  it('monte et descend parmi les frères', () => {
    expect(resolveStep(tree, 5, 'up')).toEqual({ parentId: 2, index: 0 })
    expect(resolveStep(tree, 4, 'up')).toBeNull()
    expect(resolveStep(tree, 4, 'down')).toEqual({ parentId: 2, index: 1 })
    expect(resolveStep(tree, 5, 'down')).toBeNull()
  })

  it('indente dans le frère précédent compatible', () => {
    expect(resolveStep(tree, 3, 'indent')).toBeNull() // un chapitre ne peut pas entrer dans un chapitre
    expect(resolveStep(tree, 7, 'indent')).toBeNull() // précédent = partie, refusée pour une scène
    const withChapterBefore = [...tree, n(8, 'chapter', null, 2), n(9, 'scene', null, 3)]
    expect(resolveStep(withChapterBefore, 9, 'indent')).toEqual({ parentId: 8, index: 0 })
  })

  it('désindente après le parent', () => {
    // Une scène ne peut pas devenir enfant direct d'une partie : sortir du chapitre est refusé.
    expect(resolveStep(tree, 4, 'outdent')).toBeNull()
    expect(resolveStep(tree, 2, 'outdent')).toEqual({ parentId: null, index: 1 })
    const rootChapter = [n(8, 'chapter', null, 0), n(9, 'scene', 8, 0), n(10, 'scene', null, 1)]
    expect(resolveStep(rootChapter, 9, 'outdent')).toEqual({ parentId: null, index: 1 })
    expect(resolveStep(tree, 1, 'outdent')).toBeNull()
  })
})
