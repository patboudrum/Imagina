import type { NodeKind, NodeSummary } from '@shared/project'

/** Élément de plan de test avec des valeurs neutres. */
export function makeNode(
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
    wordGoal: null,
    synopsis: '',
    pov: '',
    location: '',
    storyDate: '',
    tagIds: [],
    trashed: false,
    updatedAt: '2026-03-10T14:00:00.000Z',
    ...extra
  }
}
