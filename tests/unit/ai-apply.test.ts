import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import {
  applyProposal,
  proposalParagraphs,
  readTarget,
  type AiTarget
} from '@renderer/features/ai/ai-apply'

// ProseMirror interroge la géométrie du DOM, que jsdom n'implémente pas.
beforeEach(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }
  const rects = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList
  document.elementFromPoint = () => null
})

const p = (text: string) =>
  text === '' ? { type: 'paragraph' } : { type: 'paragraph', content: [{ type: 'text', text }] }
const created: Editor[] = []
afterEach(() => {
  for (const e of created.splice(0)) e.destroy()
})
function make(...paragraphs: string[]): Editor {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: createEditorExtensions({ isFrenchTypographyEnabled: () => false }),
    content: { type: 'doc', content: paragraphs.map(p) }
  })
  created.push(editor)
  return editor
}
/** Textes des blocs de premier niveau. */
const blocks = (e: Editor): string[] => e.state.doc.content.content.map((n) => n.textContent)
/** Sélectionne du texte par ses positions. */
const select = (e: Editor, from: number, to: number): void => {
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, from, to)))
}
/** Position du texte `needle` (début) dans le document. */
function posOf(e: Editor, needle: string): number {
  let found = -1
  e.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text?.includes(needle)) {
      found = pos + (node.text as string).indexOf(needle)
    }
  })
  return found
}

describe('proposalParagraphs', () => {
  it('découpe sur les lignes vides, retire les espaces et ignore les vides', () => {
    expect(proposalParagraphs('  Un.  \n\n\nDeux.\r\nTrois.\n')).toEqual(['Un.', 'Deux.', 'Trois.'])
    expect(proposalParagraphs(' \n ')).toEqual([])
  })
})

describe('readTarget', () => {
  it('un curseur sans sélection donne un texte vide', () => {
    const e = make('Bonjour')
    select(e, 3, 3)
    expect(readTarget(e)).toEqual({ from: 3, to: 3, text: '' })
  })

  it('lit la sélection, paragraphes séparés par une ligne vide', () => {
    const e = make('Un premier.', 'Un second.')
    select(e, posOf(e, 'premier'), posOf(e, 'second') + 6)
    expect(readTarget(e).text).toBe('premier.\n\nUn second')
  })

  it('un triple clic (fin au début du paragraphe suivant) ne prend pas le suivant', () => {
    const e = make('Un premier.', 'Un second.')
    const start = posOf(e, 'Un premier')
    select(e, start, posOf(e, 'Un second'))
    const target = readTarget(e)
    expect(target.text).toBe('Un premier.')
    expect(target.to).toBe(start + 'Un premier.'.length)
  })
})

describe('applyProposal', () => {
  it('remplace un passage au milieu d’un paragraphe', () => {
    const e = make('Il fait très froid ce soir.')
    select(e, posOf(e, 'très froid'), posOf(e, 'très froid') + 'très froid'.length)
    expect(applyProposal(e, readTarget(e), 'glacial', 'replace')).toBe('ok')
    expect(blocks(e)).toEqual(['Il fait glacial ce soir.'])
  })

  it('remplace un paragraphe entier sans laisser de paragraphe vide', () => {
    const e = make('Avant.', 'Le vieux passage.', 'Après.')
    const from = posOf(e, 'Le vieux')
    select(e, from, from + 'Le vieux passage.'.length)
    applyProposal(e, readTarget(e), 'Le passage neuf.', 'replace')
    expect(blocks(e)).toEqual(['Avant.', 'Le passage neuf.', 'Après.'])
  })

  it('une proposition de plusieurs paragraphes remplace un paragraphe', () => {
    const e = make('Avant.', 'Court.', 'Après.')
    const from = posOf(e, 'Court')
    select(e, from, from + 'Court.'.length)
    applyProposal(e, readTarget(e), 'Premier.\n\nSecond.', 'replace')
    expect(blocks(e)).toEqual(['Avant.', 'Premier.', 'Second.', 'Après.'])
  })

  it('remplace une sélection sur deux paragraphes entiers', () => {
    const e = make('Avant.', 'Un.', 'Deux.', 'Après.')
    select(e, posOf(e, 'Un.'), posOf(e, 'Deux.') + 'Deux.'.length)
    applyProposal(e, readTarget(e), 'Fusion.', 'replace')
    expect(blocks(e)).toEqual(['Avant.', 'Fusion.', 'Après.'])
  })

  it('plusieurs paragraphes proposés pour deux paragraphes entiers : aucun paragraphe vide', () => {
    const e = make('Avant.', 'Un.', 'Deux.', 'Après.')
    select(e, posOf(e, 'Un.'), posOf(e, 'Deux.') + 'Deux.'.length)
    applyProposal(e, readTarget(e), 'A.\n\nB.\n\nC.', 'replace')
    expect(blocks(e)).toEqual(['Avant.', 'A.', 'B.', 'C.', 'Après.'])
  })

  it('remplace une sélection partielle sur deux paragraphes', () => {
    const e = make('Alpha beta.', 'Gamma delta.')
    select(e, posOf(e, 'beta'), posOf(e, 'Gamma') + 'Gamma'.length)
    applyProposal(e, readTarget(e), 'X', 'replace')
    expect(blocks(e)).toEqual(['Alpha X delta.'])
  })

  it('insère après le passage, dans de nouveaux paragraphes', () => {
    const e = make('Le passage.', 'Suite.')
    const from = posOf(e, 'Le passage')
    select(e, from, from + 'Le passage.'.length)
    applyProposal(e, readTarget(e), 'Ajout un.\n\nAjout deux.', 'insert')
    expect(blocks(e)).toEqual(['Le passage.', 'Ajout un.', 'Ajout deux.', 'Suite.'])
  })

  it('sans sélection, insère après le paragraphe du curseur ; un paragraphe vide est rempli', () => {
    const e = make('Un début.', '', 'Fin.')
    select(e, 3, 3)
    applyProposal(e, readTarget(e), 'Inséré.', 'insert')
    expect(blocks(e)).toEqual(['Un début.', 'Inséré.', '', 'Fin.'])
    const empty = e.state.doc.child(2) // le paragraphe vide
    expect(empty.content.size).toBe(0)
    select(
      e,
      e.state.doc.child(0).nodeSize + e.state.doc.child(1).nodeSize + 1,
      e.state.doc.child(0).nodeSize + e.state.doc.child(1).nodeSize + 1
    )
    applyProposal(e, readTarget(e), 'Dans le vide.', 'insert')
    expect(blocks(e)).toEqual(['Un début.', 'Inséré.', 'Dans le vide.', 'Fin.'])
  })

  it('un seul « Annuler » rétablit le texte d’origine', () => {
    const e = make('Avant.', 'Le passage.', 'Après.')
    const from = posOf(e, 'Le passage')
    select(e, from, from + 'Le passage.'.length)
    applyProposal(e, readTarget(e), 'Un.\n\nDeux.', 'replace')
    expect(blocks(e)).toEqual(['Avant.', 'Un.', 'Deux.', 'Après.'])
    e.commands.undo()
    expect(blocks(e)).toEqual(['Avant.', 'Le passage.', 'Après.'])
  })

  it('refuse (et ne change rien) si le texte visé a changé depuis l’envoi', () => {
    const e = make('Le passage.')
    const from = posOf(e, 'Le passage')
    select(e, from, from + 'Le passage.'.length)
    const target = readTarget(e)
    e.commands.insertContentAt(from, 'Ajout ')
    expect(applyProposal(e, target, 'Autre.', 'replace')).toBe('stale')
    expect(blocks(e)).toEqual(['Ajout Le passage.'])
  })

  it('refuse une proposition vide, et « remplacer » sans sélection', () => {
    const e = make('Texte.')
    select(e, 2, 4)
    expect(applyProposal(e, readTarget(e), ' \n ', 'replace')).toBe('empty')
    const cursor: AiTarget = { from: 3, to: 3, text: '' }
    expect(applyProposal(e, cursor, 'Autre.', 'replace')).toBe('stale')
    expect(blocks(e)).toEqual(['Texte.'])
  })

  it('un texte contenant des chevrons reste du texte (pas de HTML interprété)', () => {
    const e = make('Le passage.')
    const from = posOf(e, 'Le passage')
    select(e, from, from + 'Le passage.'.length)
    applyProposal(e, readTarget(e), 'Un <b>texte</b> & <i>test</i>', 'replace')
    expect(blocks(e)).toEqual(['Un <b>texte</b> & <i>test</i>'])
    expect(e.getHTML()).not.toContain('<b>')
  })
})
