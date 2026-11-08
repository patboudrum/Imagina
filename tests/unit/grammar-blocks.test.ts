import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import type { GrammarIssue } from '@shared/grammar'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import {
  collectTextBlocks,
  issueAt,
  issueVisual,
  locateIssues,
  neighborIssue,
  occurrenceKey,
  type LocatedIssue
} from '@renderer/features/editor/grammar-blocks'

function issue(partial: Partial<GrammarIssue> & { start: number; end: number }): GrammarIssue {
  return {
    kind: 'grammar',
    text: '',
    ruleId: 'r',
    category: 'conj',
    message: '',
    suggestions: [],
    url: '',
    ...partial
  }
}

function makeEditor(content: object): Editor {
  return new Editor({
    element: document.createElement('div'),
    extensions: createEditorExtensions(),
    content
  })
}

describe('collectTextBlocks', () => {
  it('liste les paragraphes et titres avec leur texte, en ignorant le vide et les séparateurs', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Chapitre un' }] },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Il pleuvait.' }] },
        { type: 'sceneBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: ' ' }] },
        {
          type: 'blockquote',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Citation ici' }] }]
        }
      ]
    })
    const blocks = collectTextBlocks(editor.state.doc)
    expect(blocks.map((b) => b.text)).toEqual(['Chapitre un', 'Il pleuvait.', 'Citation ici'])
    editor.destroy()
  })

  it('compte les sauts de ligne et les marques sans décaler les positions', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Un ' },
            { type: 'text', text: 'gras', marks: [{ type: 'bold' }] },
            { type: 'hardBreak' },
            { type: 'text', text: 'poisonn final' }
          ]
        }
      ]
    })
    const [block] = collectTextBlocks(editor.state.doc)
    expect(block?.text).toBe('Un gras\npoisonn final')
    const start = block!.text.indexOf('poisonn')
    const [located] = locateIssues(block!, [issue({ start, end: start + 7, text: 'poisonn' })])
    // La position calculée désigne bien le mot dans le document ProseMirror.
    expect(editor.state.doc.textBetween(located!.from, located!.to, undefined, '\n')).toBe(
      'poisonn'
    )
    // Même chose pour un mot placé dans une partie en gras.
    const g = block!.text.indexOf('gras')
    const [bold] = locateIssues(block!, [issue({ start: g, end: g + 4, text: 'gras' })])
    expect(editor.state.doc.textBetween(bold!.from, bold!.to, undefined, '\n')).toBe('gras')
    editor.destroy()
  })

  it('donne la position de chaque paragraphe dans le document', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Premier' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second mot' }] }
      ]
    })
    const blocks = collectTextBlocks(editor.state.doc)
    const second = blocks[1]!
    const [located] = locateIssues(second, [issue({ start: 7, end: 10, text: 'mot' })])
    expect(editor.state.doc.textBetween(located!.from, located!.to)).toBe('mot')
    editor.destroy()
  })
})

describe('locateIssues', () => {
  it('écarte les remarques hors du texte ou vides', () => {
    const block = { pos: 0, text: 'abc' }
    const result = locateIssues(block, [
      issue({ start: -1, end: 2 }),
      issue({ start: 1, end: 9 }),
      issue({ start: 2, end: 2 }),
      issue({ start: 0, end: 3, text: 'abc' })
    ])
    expect(result).toHaveLength(1)
  })
})

describe('issueVisual / occurrenceKey', () => {
  it('distingue orthographe, grammaire et style', () => {
    expect(
      issueVisual(issue({ start: 0, end: 1, kind: 'spelling', ruleId: 'spelling', category: '' }))
    ).toBe('spelling')
    expect(issueVisual(issue({ start: 0, end: 1, category: 'conj' }))).toBe('grammar')
    expect(issueVisual(issue({ start: 0, end: 1, category: 'tu' }))).toBe('grammar')
    expect(issueVisual(issue({ start: 0, end: 1, category: 'bs' }))).toBe('style')
    expect(issueVisual(issue({ start: 0, end: 1, category: 'typo' }))).toBe('style')
    expect(issueVisual(issue({ start: 0, end: 1, category: 'inconnue' }))).toBe('style')
  })

  it('une occurrence se reconnaît à sa règle et à son texte', () => {
    const a = issue({ start: 0, end: 3, ruleId: 'r1', text: 'abc' })
    const b = issue({ start: 9, end: 12, ruleId: 'r1', text: 'abc' })
    const c = issue({ start: 0, end: 3, ruleId: 'r2', text: 'abc' })
    expect(occurrenceKey(a)).toBe(occurrenceKey(b))
    expect(occurrenceKey(a)).not.toBe(occurrenceKey(c))
  })
})

describe('issueAt / neighborIssue', () => {
  const list: LocatedIssue[] = [
    { issue: issue({ start: 0, end: 0 }), from: 10, to: 20 },
    { issue: issue({ start: 0, end: 0 }), from: 12, to: 15 },
    { issue: issue({ start: 0, end: 0 }), from: 40, to: 45 }
  ]

  it('choisit la remarque la plus précise sous le curseur', () => {
    expect(issueAt(list, 13)?.from).toBe(12)
    expect(issueAt(list, 18)?.from).toBe(10)
    expect(issueAt(list, 30)).toBeNull()
    expect(issueAt(list, 45)?.from).toBe(40) // bornes incluses
  })

  it('navigue vers la suivante et la précédente avec retour en boucle', () => {
    expect(neighborIssue(list, 0, 1)?.from).toBe(10)
    expect(neighborIssue(list, 12, 1)?.from).toBe(40)
    expect(neighborIssue(list, 40, 1)?.from).toBe(10) // retour au début
    expect(neighborIssue(list, 40, -1)?.from).toBe(12)
    expect(neighborIssue(list, 10, -1)?.from).toBe(40) // retour à la fin
    expect(neighborIssue([], 5, 1)).toBeNull()
  })
})
