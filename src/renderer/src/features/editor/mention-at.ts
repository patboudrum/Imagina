import type { EditorState } from '@tiptap/pm/state'
import { MENTION_MARK } from '@shared/prosemirror-text'

// Module séparé de l'extension : la palette de commandes s'en sert sans charger l'éditeur (ADR-021).

/** Fiche liée au passage sous le curseur (ou sélectionné), s'il y en a une. */
export function mentionIdAt(state: EditorState, pos?: number): number | null {
  const type = state.schema.marks[MENTION_MARK]
  if (!type) return null
  const at = pos ?? state.selection.from
  const $pos = state.doc.resolve(at)
  for (const node of [$pos.nodeAfter, $pos.nodeBefore]) {
    const mark = node?.marks.find((m) => m.type === type)
    const id = mark?.attrs['entityId']
    if (typeof id === 'number') return id
  }
  return null
}
