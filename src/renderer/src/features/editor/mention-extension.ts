import { Mark, mergeAttributes } from '@tiptap/core'
import type { MarkType } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { MENTION_MARK } from '@shared/prosemirror-text'
import type { MentionCandidate } from '@shared/world'

/**
 * Liens vers les fiches du Monde. Un lien est une MARQUE posée sur du texte ordinaire (et non
 * un nœud) : le texte reste du texte, donc les compteurs, la recherche, l'export et les
 * positions du correcteur n'en sont pas touchés. Le texte lié peut différer du nom de la fiche
 * (« le vieux comte » → Aldéran) ; renommer la fiche ne modifie donc jamais le manuscrit.
 */

/** Ce que voit l'interface pendant qu'une saisie `@…` est en cours. */
export interface MentionSuggestion {
  items: MentionCandidate[]
  index: number
  query: string
  /** Position du `@` à l'écran (le menu s'ouvre en dessous). */
  left: number
  top: number
  bottom: number
  select: (item: MentionCandidate) => void
}

export interface MentionOptions {
  /** Fiches proposées pour la saisie en cours. */
  getCandidates: (query: string) => MentionCandidate[]
  /** La fiche liée existe-t-elle encore (hors corbeille) ? */
  isKnown: (entityId: number) => boolean
  /** Ctrl+clic sur un lien. */
  onOpen: (entityId: number) => void
  /** Saisie `@…` en cours (null : plus de menu). */
  onSuggest: (suggestion: MentionSuggestion | null) => void
  /** Infobulle des liens. */
  linkTitle: string
}

interface SuggestState {
  from: number
  to: number
  query: string
  items: MentionCandidate[]
  index: number
  /** Position du `@` écarté avec Échap (le menu ne se rouvre pas pour cette saisie). */
  dismissedFrom: number | null
}

const KEY = new PluginKey<SuggestState | null>('mentionSuggest')
const DECO_KEY = new PluginKey<DecorationSet>('mentionMissing')

/** `@` précédé du début du texte, d'une espace ou d'une ponctuation ouvrante ; la saisie ne commence pas par une espace. */
const TRIGGER = /(^|[\s(«—-])@([^\s@][\p{L}\p{N}'’ -]{0,39}|)$/u

function mentionType(state: EditorState): MarkType {
  return state.schema.marks[MENTION_MARK]!
}

/** Insère le texte choisi à la place de `@saisie`, lié à la fiche. */
function insertMention(view: EditorView, from: number, to: number, item: MentionCandidate): void {
  const type = mentionType(view.state)
  const tr = view.state.tr.insertText(item.text, from, to)
  tr.addMark(from, from + item.text.length, type.create({ entityId: item.entityId }))
  // La suite de la frappe n'est pas dans le lien.
  tr.setSelection(TextSelection.create(tr.doc, from + item.text.length))
  tr.removeStoredMark(type)
  view.dispatch(tr.scrollIntoView())
  view.focus()
}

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

function computeSuggest(
  state: EditorState,
  previous: SuggestState | null,
  options: MentionOptions
): SuggestState | null {
  const { selection } = state
  if (!selection.empty) return null
  const { $from } = selection
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return null
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼')
  const match = TRIGGER.exec(before)
  if (!match) return null
  const query = match[2] ?? ''
  const to = selection.from
  const from = to - query.length - 1
  if (previous?.dismissedFrom === from) return { ...previous, items: [] }
  const items = options.getCandidates(query)
  if (items.length === 0) return null
  const sameQuery = previous?.from === from && previous.query === query
  return {
    from,
    to,
    query,
    items,
    index: sameQuery ? Math.min(previous.index, items.length - 1) : 0,
    dismissedFrom: null
  }
}

export const Mention = Mark.create<MentionOptions>({
  name: MENTION_MARK,
  // Taper à la fin d'un lien n'allonge pas le lien.
  inclusive: false,

  addOptions() {
    return {
      getCandidates: () => [],
      isKnown: () => true,
      onOpen: () => undefined,
      onSuggest: () => undefined,
      linkTitle: ''
    }
  },

  addAttributes() {
    return {
      entityId: {
        default: null,
        parseHTML: (element) => {
          const id = Number(element.getAttribute('data-mention-id'))
          return Number.isInteger(id) && id > 0 ? id : null
        },
        renderHTML: (attributes) => ({ 'data-mention-id': String(attributes['entityId']) })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-mention-id]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ class: 'mention', title: this.options.linkTitle }, HTMLAttributes),
      0
    ]
  },

  addProseMirrorPlugins() {
    const options = this.options
    const type = this.type

    const suggest = new Plugin<SuggestState | null>({
      key: KEY,
      state: {
        init: () => null,
        apply: (tr, previous, _old, newState) => {
          const meta = tr.getMeta(KEY) as { move?: number; dismiss?: boolean } | undefined
          if (meta?.dismiss && previous)
            return { ...previous, items: [], dismissedFrom: previous.from }
          const next = computeSuggest(newState, previous, options)
          if (next && meta?.move && previous && next.items.length > 0) {
            const count = next.items.length
            return { ...next, index: (previous.index + meta.move + count) % count }
          }
          return next
        }
      },
      props: {
        handleKeyDown: (view, event) => {
          const state = KEY.getState(view.state)
          if (!state || state.items.length === 0) return false
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            view.dispatch(view.state.tr.setMeta(KEY, { move: event.key === 'ArrowDown' ? 1 : -1 }))
            return true
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            const item = state.items[state.index]
            if (!item) return false
            insertMention(view, state.from, state.to, item)
            return true
          }
          if (event.key === 'Escape') {
            view.dispatch(view.state.tr.setMeta(KEY, { dismiss: true }))
            return true
          }
          return false
        },
        // Ctrl+clic (Cmd+clic) sur un lien : ouvre la fiche.
        handleClick: (view, pos, event) => {
          if (!event.ctrlKey && !event.metaKey) return false
          const id = mentionIdAt(view.state, pos)
          if (id === null) return false
          options.onOpen(id)
          return true
        }
      },
      view: () => ({
        update: (view) => {
          const state = KEY.getState(view.state)
          if (!state || state.items.length === 0) {
            options.onSuggest(null)
            return
          }
          const coords = view.coordsAtPos(state.from)
          options.onSuggest({
            items: state.items,
            index: state.index,
            query: state.query,
            left: coords.left,
            top: coords.top,
            bottom: coords.bottom,
            select: (item) => {
              const current = KEY.getState(view.state)
              if (current) insertMention(view, current.from, current.to, item)
            }
          })
        },
        destroy: () => options.onSuggest(null)
      })
    })

    // Un lien vers une fiche supprimée ou à la corbeille est signalé (le texte, lui, reste).
    const missing = new Plugin<DecorationSet>({
      key: DECO_KEY,
      state: {
        init: (_config, state) => buildMissing(state, type.name, options),
        apply: (tr, old, _prev, next) =>
          tr.docChanged ? buildMissing(next, type.name, options) : old
      },
      props: { decorations: (state) => DECO_KEY.getState(state) }
    })

    return [suggest, missing]
  }
})

function buildMissing(
  state: EditorState,
  markName: string,
  options: MentionOptions
): DecorationSet {
  const decorations: Decoration[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isText) return true
    const mark = node.marks.find((m) => m.type.name === markName)
    const id = mark?.attrs['entityId']
    if (typeof id === 'number' && !options.isKnown(id)) {
      decorations.push(Decoration.inline(pos, pos + node.nodeSize, { class: 'mention--missing' }))
    }
    return false
  })
  return DecorationSet.create(state.doc, decorations)
}
