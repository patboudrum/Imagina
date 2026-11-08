import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { matchMentionCandidates, type EntitySummary } from '@shared/world'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import { loadSceneDoc } from '@renderer/features/editor/scene-doc'
import { mentionIdAt, type MentionSuggestion } from '@renderer/features/editor/mention-extension'

// ProseMirror interroge la géométrie du DOM, que jsdom n'implémente pas.
beforeEach(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }
  const rects = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList
  document.elementFromPoint = () => null
})

// Un éditeur resté vivant laisse un minuteur de ProseMirror tourner après la fin du fichier de test.
const created: Editor[] = []
afterEach(() => created.splice(0).forEach((editor) => editor.destroy()))

function entity(id: number, name: string, aliases: string[] = [], trashed = false): EntitySummary {
  return {
    id,
    categoryId: 1,
    parentId: null,
    name,
    aliases,
    summary: '',
    hasImage: false,
    detect: true,
    trashed,
    scenes: 0,
    updatedAt: 'x'
  }
}

interface Harness {
  editor: Editor
  suggestions: Array<MentionSuggestion | null>
  last: () => MentionSuggestion | null
  opened: number[]
}

function setup(text: string, entities: EntitySummary[], known = true): Harness {
  const suggestions: Array<MentionSuggestion | null> = []
  const opened: number[] = []
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: createEditorExtensions({
      mention: {
        getCandidates: (query) => matchMentionCandidates(entities, query),
        isKnown: () => known,
        onOpen: (id) => opened.push(id),
        onSuggest: (s) => suggestions.push(s),
        linkTitle: 'Lien'
      }
    }),
    content: `<p>${text}</p>`
  })
  created.push(editor)
  // Le curseur à la fin du texte, comme après une frappe.
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  return { editor, suggestions, last: () => suggestions[suggestions.length - 1] ?? null, opened }
}

function key(editor: Editor, name: string): boolean {
  const event = new KeyboardEvent('keydown', { key: name, cancelable: true })
  return editor.view.someProp('handleKeyDown', (f) => f(editor.view, event)) === true
}

const ALDERAN = entity(1, 'Aldéran', ['le comte'])
const MARC = entity(2, 'Marc')

describe('marque « mention » : le schéma', () => {
  it('un texte qui contient un lien est lu tel quel (jamais en mode dégradé)', () => {
    const json = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Voir ' },
            { type: 'text', text: 'Aldéran', marks: [{ type: 'mention', attrs: { entityId: 4 } }] }
          ]
        }
      ]
    })
    const loaded = loadSceneDoc(json)
    expect(loaded.degraded).toBe(false)
    expect(JSON.stringify(loaded.doc)).toContain('"entityId":4')
  })

  it('le lien survit à un aller-retour dans l’éditeur et au HTML', () => {
    const { editor } = setup('', [])
    editor.commands.setContent({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Marc', marks: [{ type: 'mention', attrs: { entityId: 9 } }] }
          ]
        }
      ]
    })
    expect(JSON.stringify(editor.getJSON())).toContain('"entityId":9')
    expect(editor.getHTML()).toContain('data-mention-id="9"')
    // Le HTML collé retrouve le lien.
    editor.commands.setContent(
      '<p><span data-mention-id="9">Marc</span> et <span data-mention-id="x">non</span></p>'
    )
    const json = JSON.stringify(editor.getJSON())
    expect(json).toContain('"entityId":9')
    expect(json).not.toContain('"x"')
  })
})

describe('saisie @', () => {
  it('propose les fiches dont le nom commence par la saisie', () => {
    const h = setup('Bonjour @ald', [ALDERAN, MARC])
    expect(h.last()?.items.map((i) => i.entityId)).toEqual([1])
    expect(h.last()?.query).toBe('ald')
  })

  it('propose tout juste après le @, au début du texte comme après une espace', () => {
    expect(setup('@', [ALDERAN, MARC]).last()?.items).toHaveLength(2)
    expect(setup('Il dit : @', [ALDERAN]).last()?.items).toHaveLength(1)
    expect(setup('« @Ma', [MARC]).last()?.items).toHaveLength(1)
  })

  it('ne s’ouvre pas dans une adresse e-mail, sans correspondance ou avec une espace après @', () => {
    expect(setup('écrire à jean@ald', [ALDERAN]).last()).toBeNull()
    expect(setup('Bonjour @zzz', [ALDERAN]).last()).toBeNull()
    expect(setup('Bonjour @ ald', [ALDERAN]).last()).toBeNull()
  })

  it('propose un surnom avec le nom de la fiche', () => {
    const h = setup('Voici @le co', [ALDERAN])
    expect(h.last()?.items[0]).toMatchObject({ text: 'le comte', name: 'Aldéran' })
  })

  it('Entrée relie la fiche : le texte est remplacé et marqué, la frappe suivante ne l’est pas', () => {
    const h = setup('Bonjour @ald', [ALDERAN])
    expect(key(h.editor, 'Enter')).toBe(true)
    expect(h.editor.getText()).toBe('Bonjour Aldéran')
    const para = h.editor.getJSON().content?.[0]?.content ?? []
    expect(para[1]).toMatchObject({
      text: 'Aldéran',
      marks: [{ type: 'mention', attrs: { entityId: 1 } }]
    })
    h.editor.commands.insertContent(' sourit')
    const after = h.editor.getJSON().content?.[0]?.content ?? []
    expect(after[after.length - 1]).toEqual({ type: 'text', text: ' sourit' })
    expect(h.last()).toBeNull()
  })

  it('Tab fonctionne comme Entrée ; les flèches changent le choix', () => {
    const h = setup('@', [ALDERAN, MARC])
    expect(h.last()?.index).toBe(0)
    key(h.editor, 'ArrowDown')
    expect(h.last()?.index).toBe(1)
    key(h.editor, 'ArrowDown')
    expect(h.last()?.index).toBe(0)
    key(h.editor, 'ArrowUp')
    expect(h.last()?.index).toBe(1)
    expect(key(h.editor, 'Tab')).toBe(true)
    expect(h.editor.getText()).toBe('Marc')
  })

  it('Échap ferme le menu et il ne se rouvre pas pour cette saisie', () => {
    const h = setup('Bonjour @ald', [ALDERAN])
    expect(h.last()).not.toBeNull()
    expect(key(h.editor, 'Escape')).toBe(true)
    expect(h.last()).toBeNull()
    expect(h.editor.getText()).toBe('Bonjour @ald')
    // Sans menu, Entrée garde son rôle normal (nouveau paragraphe) : aucun lien n'est créé.
    key(h.editor, 'Enter')
    expect(JSON.stringify(h.editor.getJSON())).not.toContain('mention')
    expect(h.editor.getJSON().content).toHaveLength(2)
  })

  it('choisir à la souris (select) relie aussi', () => {
    const h = setup('@ma', [ALDERAN, MARC])
    const item = h.last()!.items[0]!
    h.last()!.select(item)
    expect(h.editor.getText()).toBe('Marc')
    expect(JSON.stringify(h.editor.getJSON())).toContain('"entityId":2')
  })

  it('les fiches à la corbeille ne sont pas proposées', () => {
    const h = setup('@al', [entity(1, 'Aldéran', [], true)])
    expect(h.last()).toBeNull()
  })
})

describe('ouvrir un lien', () => {
  const linked = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Voir ' },
          { type: 'text', text: 'Aldéran', marks: [{ type: 'mention', attrs: { entityId: 1 } }] },
          { type: 'text', text: ' ici' }
        ]
      }
    ]
  }

  it('Ctrl+clic sur le lien ouvre la fiche, un clic simple non', () => {
    const h = setup('', [ALDERAN])
    h.editor.commands.setContent(linked)
    const pos = 8 // au milieu de « Aldéran »
    const click = (ctrl: boolean): boolean =>
      h.editor.view.someProp('handleClick', (f) =>
        f(h.editor.view, pos, { ctrlKey: ctrl, metaKey: false } as MouseEvent)
      ) === true
    expect(click(false)).toBe(false)
    expect(h.opened).toEqual([])
    expect(click(true)).toBe(true)
    expect(h.opened).toEqual([1])
  })

  it('Ctrl+clic hors d’un lien ne fait rien', () => {
    const h = setup('', [ALDERAN])
    h.editor.commands.setContent(linked)
    const handled = h.editor.view.someProp('handleClick', (f) =>
      f(h.editor.view, 2, { ctrlKey: true, metaKey: false } as MouseEvent)
    )
    expect(handled).not.toBe(true)
    expect(h.opened).toEqual([])
  })

  it('mentionIdAt trouve la fiche sous le curseur (pour la palette)', () => {
    const h = setup('', [ALDERAN])
    h.editor.commands.setContent(linked)
    h.editor.commands.setTextSelection(8)
    expect(mentionIdAt(h.editor.state)).toBe(1)
    h.editor.commands.setTextSelection(2)
    expect(mentionIdAt(h.editor.state)).toBeNull()
  })

  it('un lien vers une fiche inconnue est signalé, sans toucher au texte', () => {
    const h = setup('', [], false)
    h.editor.commands.setContent(linked)
    expect(h.editor.view.dom.querySelector('.mention--missing')?.textContent).toBe('Aldéran')
    expect(h.editor.getText()).toContain('Aldéran')
  })
})

describe('texte brut et compteurs', () => {
  it('un lien ne change ni le texte ni le nombre de mots', async () => {
    const { docToPlainText, countWords } = await import('@shared/prosemirror-text')
    const plain = JSON.stringify({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Voir Aldéran ici' }] }]
    })
    const linked = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Voir ' },
            { type: 'text', text: 'Aldéran', marks: [{ type: 'mention', attrs: { entityId: 1 } }] },
            { type: 'text', text: ' ici' }
          ]
        }
      ]
    })
    expect(docToPlainText(linked)).toBe(docToPlainText(plain))
    expect(countWords(docToPlainText(linked))).toBe(3)
  })
})
