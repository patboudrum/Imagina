import { Extension } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { frenchTypographyEdit } from '@shared/french-typography'

export interface FrenchTypographyOptions {
  /** Lu à chaque frappe : le réglage peut être modifié sans recréer l'éditeur. */
  isEnabled: () => boolean
}

/** Contexte regardé avant le curseur (suffisant pour toutes les règles). */
const CONTEXT_CHARS = 200

/**
 * Applique la typographie française pendant la frappe (voir `shared/french-typography.ts`).
 * Chaque correction forme son propre pas d'historique : Ctrl+Z l'annule seule, sans effacer le
 * texte tapé avant.
 */
export const FrenchTypography = Extension.create<FrenchTypographyOptions>({
  name: 'frenchTypography',
  // Avant les règles de saisie de Markdown : « - » + espace est un tiret de dialogue, pas une liste.
  priority: 1000,

  addOptions() {
    return { isEnabled: () => true }
  },

  addProseMirrorPlugins() {
    const { isEnabled } = this.options
    return [
      new Plugin({
        key: new PluginKey('frenchTypography'),
        props: {
          handleTextInput(view, from, to, text) {
            if (!isEnabled() || Array.from(text).length !== 1) return false
            const $from = view.state.doc.resolve(from)
            const parent = $from.parent
            if (!parent.isTextblock || parent.type.spec.code) return false

            const start = Math.max(0, $from.parentOffset - CONTEXT_CHARS)
            const before = parent.textBetween(start, $from.parentOffset, undefined, '\n')
            const edit = frenchTypographyEdit(before, text)
            if (!edit) return false

            if (edit.insert === '' && edit.deleteBefore === 0) return true // caractère avalé

            const replaceFrom = from - edit.deleteBefore
            view.dispatch(closeHistory(view.state.tr))
            const tr = view.state.tr.insertText(edit.insert, replaceFrom, to)
            tr.setSelection(TextSelection.create(tr.doc, replaceFrom + edit.insert.length))
            view.dispatch(tr.scrollIntoView())
            return true
          }
        }
      })
    ]
  }
})
