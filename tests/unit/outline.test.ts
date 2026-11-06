import { describe, expect, it } from 'vitest'
import type { NodeKind, NodeSummary } from '@shared/project'
import { buildOutline, totalWords } from '@renderer/lib/outline'

function node(
  id: number,
  kind: NodeKind,
  parentId: number | null,
  position: number,
  extra: Partial<NodeSummary> = {}
): NodeSummary {
  return {
    id,
    parentId,
    kind,
    position,
    title: `n${id}`,
    statusId: null,
    wordCount: 0,
    charCount: 0,
    trashed: false,
    updatedAt: 'x',
    ...extra
  }
}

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
