import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as PmNode } from '@tiptap/pm/model'
import type { FocusLevel } from '@renderer/lib/focus-settings'
import { sentenceAt, splitSentences } from '@renderer/lib/sentences'

export interface FocusOptions {
  /** Ce qui reste net autour du curseur (« off » hors mode sans distraction). */
  getLevel: () => FocusLevel
  /** Mode machine à écrire actif (jamais hors mode sans distraction). */
  isTypewriter: () => boolean
}

/** Classe du bloc de texte qui contient le curseur (les autres sont estompés par la feuille de style). */
export const FOCUS_ACTIVE_CLASS = 'focus-active'
/** Classe des portions estompées à l'intérieur du paragraphe courant (focus « phrase »). */
export const FOCUS_DIM_CLASS = 'focus-dim'
/** Part de la hauteur visible où se tient la ligne courante en mode machine à écrire. */
const TYPEWRITER_ANCHOR = 0.45

export const focusPluginKey = new PluginKey('imaginaFocus')

/** Bloc de texte qui contient la position, avec sa position de début. */
function textblockAt(state: EditorState): { node: PmNode; pos: number } | null {
  const { $head } = state.selection
  for (let depth = $head.depth; depth > 0; depth -= 1) {
    const node = $head.node(depth)
    if (node.isTextblock) return { node, pos: $head.before(depth) }
  }
  return null
}

/**
 * Texte d'un bloc avec UN caractère par position (les nœuds en ligne sans texte, comme un saut de
 * ligne, valent un caractère de remplacement) : les décalages du texte sont ceux du document.
 * Retourne null si cette correspondance n'est pas garantie.
 */
function blockText(block: PmNode): string | null {
  const text = block.textBetween(0, block.content.size, undefined, '￼')
  return text.length === block.content.size ? text : null
}

/** Décorations du focus : bloc courant net ; en mode « phrase », le reste du bloc estompé. */
export function buildFocusDecorations(state: EditorState, level: FocusLevel): DecorationSet | null {
  if (level === 'off') return null
  const active = textblockAt(state)
  if (!active) return null
  const decorations = [
    Decoration.node(active.pos, active.pos + active.node.nodeSize, { class: FOCUS_ACTIVE_CLASS })
  ]
  if (level === 'sentence') {
    const text = blockText(active.node)
    if (text !== null && text.length > 0) {
      const offset = Math.min(Math.max(state.selection.head - (active.pos + 1), 0), text.length)
      const sentence = sentenceAt(splitSentences(text), offset)
      const base = active.pos + 1
      if (sentence.start > 0) {
        decorations.push(Decoration.inline(base, base + sentence.start, { class: FOCUS_DIM_CLASS }))
      }
      if (sentence.end < text.length) {
        decorations.push(
          Decoration.inline(base + sentence.end, base + text.length, { class: FOCUS_DIM_CLASS })
        )
      }
    }
  }
  return DecorationSet.create(state.doc, decorations)
}

/** Fait défiler la zone d'écriture pour que le curseur soit à hauteur fixe. Retourne false si impossible. */
function centerCaret(view: EditorView): boolean {
  const scroller = view.dom.closest<HTMLElement>('.scene-editor__scroll')
  if (!scroller) return false
  let caret: { top: number; bottom: number }
  try {
    caret = view.coordsAtPos(view.state.selection.head)
  } catch {
    return false
  }
  const box = scroller.getBoundingClientRect()
  const delta = (caret.top + caret.bottom) / 2 - (box.top + box.height * TYPEWRITER_ANCHOR)
  // Un écart de moins d'un demi-pixel est du bruit d'arrondi : inutile de défiler.
  if (Math.abs(delta) >= 0.5) scroller.scrollTop += delta
  return true
}

/**
 * Mode sans distraction dans l'éditeur : focus sur la phrase ou le paragraphe (estompage par
 * décorations, aucune modification du document) et mode machine à écrire (la ligne courante
 * reste à hauteur fixe).
 */
export const Focus = Extension.create<FocusOptions>({
  name: 'imaginaFocus',

  addOptions() {
    return { getLevel: () => 'off', isTypewriter: () => false }
  },

  addProseMirrorPlugins() {
    const { getLevel, isTypewriter } = this.options
    return [
      new Plugin({
        key: focusPluginKey,
        props: {
          decorations: (state) => buildFocusDecorations(state, getLevel()),
          // ProseMirror demande ce défilement après une frappe ou un déplacement au clavier
          // (jamais pour un clic) : en mode machine à écrire, on le remplace par le centrage.
          handleScrollToSelection: (view) => (isTypewriter() ? centerCaret(view) : false)
        }
      })
    ]
  }
})
