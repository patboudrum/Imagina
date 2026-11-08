import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import {
  buildFocusDecorations,
  FOCUS_ACTIVE_CLASS,
  FOCUS_DIM_CLASS
} from '@renderer/features/editor/focus-extension'
import type { FocusLevel } from '@renderer/lib/focus-settings'

// ProseMirror interroge la géométrie du DOM, que jsdom n'implémente pas.
beforeEach(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }
  const rects = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList
  document.elementFromPoint = () => null
  window.scrollBy = () => undefined // jsdom : « not implemented »
})

let level: FocusLevel = 'off'
let typewriter = false
const editors: Editor[] = []

afterEach(() => {
  editors.splice(0).forEach((e) => e.destroy())
  level = 'off'
  typewriter = false
})

function para(text: string): object {
  return { type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }
}

function makeEditor(blocks: string[]): Editor {
  const holder = document.createElement('div')
  holder.className = 'scene-editor__scroll'
  document.body.append(holder)
  const editor = new Editor({
    element: holder,
    extensions: createEditorExtensions({
      focus: { getLevel: () => level, isTypewriter: () => typewriter }
    }),
    content: { type: 'doc', content: blocks.map(para) }
  })
  editors.push(editor)
  return editor
}

/** Place le curseur à `offset` caractères du début du bloc numéro `index`. */
function cursorIn(editor: Editor, index: number, offset: number): void {
  let pos = 0
  editor.state.doc.forEach((node, start, i) => {
    if (i === index) pos = start + 1 + offset
  })
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)))
}

/** Textes (par classe) que les décorations de focus recouvrent. */
function decorated(editor: Editor, className: string): string[] {
  const set = buildFocusDecorations(editor.state, level)
  if (!set) return []
  return set
    .find()
    .filter(
      (d) =>
        (d as unknown as { type: { attrs: { class?: string } } }).type.attrs.class === className
    )
    .map((d) => editor.state.doc.textBetween(d.from, d.to, ' '))
}

describe('focus dans l’éditeur', () => {
  it('ne décore rien quand le focus est désactivé', () => {
    const editor = makeEditor(['Un.', 'Deux.'])
    expect(buildFocusDecorations(editor.state, 'off')).toBeNull()
    expect(editor.view.dom.querySelector(`.${FOCUS_ACTIVE_CLASS}`)).toBeNull()
  })

  it('paragraphe : seul le bloc du curseur reçoit la classe active', () => {
    level = 'paragraph'
    const editor = makeEditor(['Premier bloc.', 'Deuxième bloc.', 'Troisième.'])
    cursorIn(editor, 1, 3)
    const active = editor.view.dom.querySelectorAll(`.${FOCUS_ACTIVE_CLASS}`)
    expect(active).toHaveLength(1)
    expect(active[0]?.textContent).toBe('Deuxième bloc.')
    // Aucune portion estompée à l’intérieur : le bloc entier est net.
    expect(editor.view.dom.querySelector(`.${FOCUS_DIM_CLASS}`)).toBeNull()
    // Le focus suit le curseur.
    cursorIn(editor, 2, 0)
    expect(editor.view.dom.querySelector(`.${FOCUS_ACTIVE_CLASS}`)?.textContent).toBe('Troisième.')
  })

  it('phrase : le reste du paragraphe courant est estompé', () => {
    level = 'sentence'
    const editor = makeEditor(['Il pleut. Elle sort. Fin.'])
    cursorIn(editor, 0, 13) // dans « Elle sort. »
    expect(decorated(editor, FOCUS_DIM_CLASS)).toEqual(['Il pleut. ', 'Fin.'])
    const dimmed = [...editor.view.dom.querySelectorAll(`.${FOCUS_DIM_CLASS}`)].map(
      (n) => n.textContent
    )
    expect(dimmed).toEqual(['Il pleut. ', 'Fin.'])
  })

  it('phrase : première et dernière phrase n’estompent qu’un côté', () => {
    level = 'sentence'
    const editor = makeEditor(['Un. Deux. Trois.'])
    cursorIn(editor, 0, 1)
    expect(decorated(editor, FOCUS_DIM_CLASS)).toEqual(['Deux. Trois.'])
    cursorIn(editor, 0, 16)
    expect(decorated(editor, FOCUS_DIM_CLASS)).toEqual(['Un. Deux. '])
  })

  it('phrase : un paragraphe vide ne produit pas d’estompage', () => {
    level = 'sentence'
    const editor = makeEditor([''])
    expect(decorated(editor, FOCUS_DIM_CLASS)).toEqual([])
    expect(editor.view.dom.querySelector(`.${FOCUS_ACTIVE_CLASS}`)).not.toBeNull()
  })

  it('ne modifie jamais le document', () => {
    level = 'sentence'
    const editor = makeEditor(['Il pleut. Elle sort.'])
    const before = JSON.stringify(editor.getJSON())
    cursorIn(editor, 0, 12)
    level = 'paragraph'
    editor.view.dispatch(editor.state.tr)
    expect(JSON.stringify(editor.getJSON())).toBe(before)
  })
})

describe('mode machine à écrire', () => {
  function stubGeometry(editor: Editor, caretMiddle: number, scrollerHeight: number): HTMLElement {
    const scroller = editor.view.dom.closest<HTMLElement>('.scene-editor__scroll')
    if (!scroller) throw new Error('zone de défilement absente')
    scroller.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: scrollerHeight,
        height: scrollerHeight,
        left: 0,
        right: 0,
        width: 0
      }) as DOMRect
    // jsdom ne gère pas le défilement : la position est une simple propriété.
    Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true })
    // ProseMirror ne demande ce défilement que si la sélection du navigateur est dans l'éditeur.
    window.getSelection()?.collapse(editor.view.dom.querySelector('p'), 0)
    editor.view.coordsAtPos = () =>
      ({ top: caretMiddle - 10, bottom: caretMiddle + 10, left: 0, right: 0 }) as never
    return scroller
  }

  it('recentre la ligne courante quand ProseMirror demande de la rendre visible', () => {
    typewriter = true
    const editor = makeEditor(['Un', 'Deux'])
    const scroller = stubGeometry(editor, 700, 1000) // ligne en bas, repère à 45 % = 450
    scroller.scrollTop = 0
    editor.view.dispatch(editor.state.tr.scrollIntoView())
    expect(scroller.scrollTop).toBe(250)
  })

  it('laisse faire ProseMirror quand le mode est désactivé', () => {
    typewriter = false
    const editor = makeEditor(['Un'])
    const scroller = stubGeometry(editor, 700, 1000)
    scroller.scrollTop = 0
    editor.view.dispatch(editor.state.tr.scrollIntoView())
    expect(scroller.scrollTop).toBe(0)
  })

  it('ne défile pas pour un écart négligeable', () => {
    typewriter = true
    const editor = makeEditor(['Un'])
    const scroller = stubGeometry(editor, 450.2, 1000)
    scroller.scrollTop = 40
    editor.view.dispatch(editor.state.tr.scrollIntoView())
    expect(scroller.scrollTop).toBe(40)
  })

  it('un simple changement de sélection (clic) ne recentre pas', () => {
    typewriter = true
    const editor = makeEditor(['Un', 'Deux'])
    const scroller = stubGeometry(editor, 700, 1000)
    scroller.scrollTop = 0
    const spy = vi.spyOn(editor.view, 'coordsAtPos')
    cursorIn(editor, 1, 1) // pas de scrollIntoView : comme une sélection à la souris
    expect(spy).not.toHaveBeenCalled()
    expect(scroller.scrollTop).toBe(0)
  })
})
