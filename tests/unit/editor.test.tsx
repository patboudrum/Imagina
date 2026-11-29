import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import { DOMParser as PmDOMParser } from '@tiptap/pm/model'
import '@renderer/i18n'
import { createEditorExtensions, editorSchema } from '@renderer/features/editor/extensions'
import { getCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { SceneEditor } from '@renderer/features/editor/SceneEditor'
import { loadSceneDoc } from '@renderer/features/editor/scene-doc'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useEditorStore } from '@renderer/store/editor-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useUiStore } from '@renderer/store/ui-store'
import { useProjectStore } from '@renderer/store/project-store'
import { NNBSP, NBSP } from '@shared/french-typography'
import { docToPlainText, textToDocJson } from '@shared/prosemirror-text'
import type { NodeDetail, NodeSummary } from '@shared/project'
import { makeNode } from './fixtures'

// ProseMirror interroge la géométrie du DOM, que jsdom n'implémente pas.
beforeEach(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }
  const rects = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList
  document.elementFromPoint = () => null
})

function makeEditor(content: object | string = { type: 'doc', content: [{ type: 'paragraph' }] }) {
  return new Editor({
    element: document.createElement('div'),
    extensions: createEditorExtensions({ isFrenchTypographyEnabled: () => settingsOn }),
    content
  })
}
let settingsOn = true

/** Simule la frappe comme le fait le navigateur : le plugin d'abord, sinon insertion normale. */
function typeText(editor: Editor, text: string): void {
  for (const ch of Array.from(text)) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', (f) =>
      f(editor.view, from, to, ch, () => editor.state.tr.insertText(ch, from, to))
    )
    if (!handled) editor.view.dispatch(editor.state.tr.insertText(ch, from, to))
  }
}

afterEach(() => {
  settingsOn = true
})

describe('schéma et chargement du contenu', () => {
  it('lit un document riche sans le dégrader', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Titre' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'gras', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' et ', marks: [] },
            { type: 'text', text: 'souligné', marks: [{ type: 'underline' }] }
          ]
        },
        { type: 'sceneBreak' },
        {
          type: 'blockquote',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'cité' }] }]
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }]
            }
          ]
        }
      ]
    }
    const loaded = loadSceneDoc(JSON.stringify(doc))
    expect(loaded.degraded).toBe(false)
    expect(loaded.doc).toEqual(doc)
  })

  it('lit les documents de la phase 2 (texte brut en paragraphes)', () => {
    const loaded = loadSceneDoc(textToDocJson('Il pleuvait.\n\n— Entrez.'))
    expect(loaded.degraded).toBe(false)
  })

  it('un type de nœud inconnu ne produit jamais une page blanche : le texte est conservé', () => {
    const futur = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Texte précieux.' }] },
        { type: 'footnote', content: [{ type: 'text', text: 'Une note.' }] }
      ]
    })
    const loaded = loadSceneDoc(futur)
    expect(loaded.degraded).toBe(true)
    expect(docToPlainText(JSON.stringify(loaded.doc))).toContain('Texte précieux.')
  })

  it('un JSON illisible donne un document vide signalé comme dégradé', () => {
    const loaded = loadSceneDoc('{pas du json')
    expect(loaded.degraded).toBe(true)
    expect(loaded.doc.type).toBe('doc')
  })

  it('le schéma reste aligné avec l’extraction de texte (séparateur de scène et blocs)', () => {
    const names = Object.keys(editorSchema().nodes)
    expect(names).toEqual(
      expect.arrayContaining([
        'sceneBreak',
        'heading',
        'blockquote',
        'bulletList',
        'orderedList',
        'hardBreak'
      ])
    )
    const editor = makeEditor({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'un' }] },
        { type: 'sceneBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: 'deux' }] }
      ]
    })
    expect(docToPlainText(JSON.stringify(editor.getJSON()))).toBe('un\n\ndeux')
    editor.destroy()
  })

  it('l’historique d’annulation est illimité en pratique', () => {
    const editor = makeEditor()
    const ext = editor.extensionManager.extensions.find((e) => e.name === 'undoRedo')
    expect((ext?.options as { depth: number }).depth).toBeGreaterThan(10_000)
    editor.destroy()
  })
})

describe('typographie française dans l’éditeur', () => {
  it('corrige pendant la frappe', () => {
    const editor = makeEditor()
    typeText(editor, `- Tu viens? Il dit "oui"... l'heure : midi`)
    expect(editor.getText()).toBe(
      `—${NBSP}Tu viens${NNBSP}? Il dit «${NNBSP}oui${NNBSP}»… l’heure${NBSP}: midi`
    )
    editor.destroy()
  })

  it('place le curseur après le texte inséré', () => {
    const editor = makeEditor()
    typeText(editor, 'Vraiment?')
    typeText(editor, ' fin')
    expect(editor.getText()).toBe(`Vraiment${NNBSP}? fin`)
    editor.destroy()
  })

  it('respecte le réglage : désactivée, le texte est inchangé', () => {
    settingsOn = false
    const editor = makeEditor()
    typeText(editor, `Quoi? "oui"`)
    expect(editor.getText()).toBe('Quoi? "oui"')
    editor.destroy()
  })

  it('Ctrl+Z n’annule que la correction, pas le texte précédent', () => {
    const editor = makeEditor()
    typeText(editor, 'Bonjour')
    typeText(editor, '?')
    expect(editor.getText()).toBe(`Bonjour${NNBSP}?`)
    editor.commands.undo()
    expect(editor.getText()).toBe('Bonjour')
    editor.destroy()
  })

  it('« - » + espace donne un tiret de dialogue plutôt qu’une liste', () => {
    const editor = makeEditor()
    typeText(editor, '- Bonjour')
    expect(editor.getJSON().content?.[0]?.type).toBe('paragraph')
    editor.destroy()
  })

  it('sans la typographie, « - » + espace crée une liste à puces (comportement Markdown)', () => {
    settingsOn = false
    const editor = makeEditor()
    editor.commands.insertContent('')
    // Les règles de saisie s'exécutent sur handleTextInput, comme la frappe réelle.
    const { from, to } = editor.state.selection
    editor.view.dispatch(editor.state.tr.insertText('-', from, to))
    const { from: f2, to: t2 } = editor.state.selection
    editor.view.someProp('handleTextInput', (f) =>
      f(editor.view, f2, t2, ' ', () => editor.state.tr.insertText(' ', f2, t2))
    )
    expect(editor.getJSON().content?.[0]?.type).toBe('bulletList')
    editor.destroy()
  })

  it('nettoie le formatage externe au collage (couleurs, polices, tailles)', () => {
    // Le collage passe par l'analyseur DOM du schéma : ce qu'il ne connaît pas est écarté.
    const html = document.createElement('div')
    html.innerHTML =
      '<p style="color:red;font-size:30px"><span style="font-family:Comic Sans MS">Bonjour</span> ' +
      '<b style="color:blue">gras</b> <a href="https://x.fr">lien</a></p><hr><p>Suite</p>'
    const doc = PmDOMParser.fromSchema(editorSchema()).parse(html)
    const json = JSON.stringify(doc.toJSON())
    expect(json).not.toMatch(/color|font|style|href|Comic/)
    expect(doc.textContent).toContain('Bonjour gras lien')
    expect(json).toContain('"type":"sceneBreak"')
    expect(json).toContain('"type":"bold"')
  })

  it('insère un séparateur de scène suivi d’un paragraphe pour continuer à écrire', () => {
    const editor = makeEditor()
    typeText(editor, 'Fin de scène.')
    editor.commands.setSceneBreak()
    const types = editor.getJSON().content?.map((n) => n.type)
    expect(types).toEqual(['paragraph', 'sceneBreak', 'paragraph'])
    editor.destroy()
  })

  it('« *** » + espace crée un séparateur de scène', () => {
    const editor = makeEditor()
    typeText(editor, '*** ')
    expect(editor.getJSON().content?.some((n) => n.type === 'sceneBreak')).toBe(true)
    editor.destroy()
  })
})

describe('composant SceneEditor', () => {
  const summary: NodeSummary = makeNode(7, 'scene', null, 0, { title: 'Scène 1', updatedAt: 'x' })

  function installApi(contentJson: string, saveContent = vi.fn()) {
    const detail: NodeDetail = { ...summary, notes: '', contentJson }
    const get = vi.fn().mockResolvedValue({ ok: true, data: detail })
    saveContent.mockImplementation(async () => ({
      ok: true,
      data: {
        nodeId: 7,
        wordCount: 3,
        charCount: 10,
        projectWordCount: 3,
        todayWords: 3,
        savedAt: 'x'
      }
    }))
    window.imagina = { nodes: { get, saveContent } } as unknown as typeof window.imagina
    return { get, saveContent }
  }

  beforeEach(() => {
    useProjectStore.setState({ nodes: [summary], selectedNodeId: 7 })
    useEditorStore.setState({ stats: null })
    useEditorSettings.getState().update({ frenchTypography: true })
  })

  afterEach(() => {
    delete (window as { imagina?: unknown }).imagina
    useUiStore.setState({ focusMode: false })
    useFocusSettings.getState().reset()
  })

  it('charge la scène, affiche les compteurs et le texte', async () => {
    installApi(textToDocJson('Il pleuvait sur Aval.'))
    render(<SceneEditor nodeId={7} />)
    const editor = await screen.findByTestId('editor-content')
    expect(editor).toHaveTextContent('Il pleuvait sur Aval.')
    await waitFor(() => expect(screen.getByTestId('stat-words')).toHaveTextContent('4 mots'))
    expect(screen.getByTestId('stat-chars')).toHaveTextContent('21 caractères')
    expect(screen.getByTestId('stat-chars-no-spaces')).toHaveTextContent('18 sans espaces')
    expect(screen.getByTestId('stat-reading')).toHaveTextContent('1 min')
  })

  // Régression (CI Linux) : l'éditeur d'une scène est créé de façon asynchrone et prenait le focus
  // en s'ouvrant, même quand l'utilisateur renommait déjà une ligne du plan (F2 juste après avoir
  // sélectionné ou dupliqué une scène) : le champ de renommage perdait le focus et disparaissait.
  it('ne prend pas le focus à un champ de saisie où l’on est déjà en train d’écrire', async () => {
    installApi(textToDocJson('Il pleuvait sur Aval.'))
    const rename = document.createElement('input')
    document.body.appendChild(rename)
    rename.focus()
    expect(rename).toHaveFocus()
    try {
      render(<SceneEditor nodeId={7} />)
      await screen.findByTestId('editor-content')
      await waitFor(() => expect(getCurrentEditor()).not.toBeNull())
      // Laisse passer la création différée de l'éditeur (c'est elle qui prenait le focus).
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 60))
      })
      expect(rename).toHaveFocus()
    } finally {
      rename.remove()
    }
  })

  it('prend le focus, curseur à la fin, quand rien d’autre n’est en cours de saisie', async () => {
    installApi(textToDocJson('Il pleuvait sur Aval.'))
    expect(document.activeElement === document.body).toBe(true)
    render(<SceneEditor nodeId={7} />)
    await waitFor(() => expect(screen.getByTestId('editor-content')).toHaveFocus())
  })

  it('l’éditeur affiché est celui que les commandes et l’assistant IA retrouvent (aussi en mode développement)', async () => {
    installApi(textToDocJson('Il pleuvait sur Aval.'))
    // En développement, React monte, démonte puis remonte les composants (StrictMode) : la
    // référence à l'éditeur ne doit pas être perdue par ce démontage factice.
    const { unmount } = render(
      <StrictMode>
        <SceneEditor nodeId={7} />
      </StrictMode>
    )
    await screen.findByTestId('editor-content')
    await waitFor(() => expect(getCurrentEditor()).not.toBeNull())
    expect(getCurrentEditor()?.getText()).toContain('Il pleuvait sur Aval.')
    // Au vrai démontage, elle est bien retirée.
    unmount()
    expect(getCurrentEditor()).toBeNull()
  })

  it('en mode sans distraction : outils et compteurs masqués, texte et enregistrement intacts', async () => {
    const { saveContent } = installApi(textToDocJson('Il pleut. Elle sort.'))
    render(<SceneEditor nodeId={7} />)
    await screen.findByTestId('editor-content')
    expect(screen.getByRole('toolbar')).toBeInTheDocument()
    expect(screen.getByTestId('scene-editor')).toHaveAttribute('data-focus', 'false')

    useFocusSettings.getState().update({ focusLevel: 'sentence', typewriter: true })
    act(() => useUiStore.getState().setFocusMode(true))
    const surface = screen.getByTestId('scene-editor')
    expect(surface).toHaveAttribute('data-focus', 'true')
    expect(surface).toHaveAttribute('data-focus-level', 'sentence')
    expect(surface).toHaveAttribute('data-typewriter', 'true')
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(screen.queryByTestId('scene-stats')).not.toBeInTheDocument()
    // Le bloc courant est mis en avant ; changer de mode ne modifie ni n'enregistre le texte.
    await waitFor(() =>
      expect(screen.getByTestId('editor-content').querySelector('.focus-active')).not.toBeNull()
    )
    expect(screen.getByTestId('editor-content')).toHaveTextContent('Il pleut. Elle sort.')
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(saveContent).not.toHaveBeenCalled()

    act(() => useUiStore.getState().setFocusMode(false))
    expect(screen.getByRole('toolbar')).toBeInTheDocument()
    expect(screen.getByTestId('scene-editor')).not.toHaveAttribute('data-focus-level')
    expect(screen.getByTestId('editor-content').querySelector('.focus-active')).toBeNull()
  })

  it('n’ouvre jamais une page vide modifiable si la lecture échoue', async () => {
    const get = vi.fn().mockRejectedValue(new Error('boom'))
    window.imagina = { nodes: { get } } as unknown as typeof window.imagina
    render(<SceneEditor nodeId={7} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de lire cette scène')
    expect(screen.queryByTestId('editor-content')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  })

  it('prévient quand le contenu stocké n’est lisible que comme texte', async () => {
    installApi(
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Sauvé.' }] },
          { type: 'inconnu' }
        ]
      })
    )
    render(<SceneEditor nodeId={7} />)
    expect(await screen.findByTestId('degraded-banner')).toBeInTheDocument()
    expect(screen.getByTestId('editor-content')).toHaveTextContent('Sauvé.')
  })

  it('n’enregistre rien tant que rien n’est modifié', async () => {
    const { saveContent } = installApi(textToDocJson('Intact.'))
    const { unmount } = render(<SceneEditor nodeId={7} />)
    await screen.findByTestId('editor-content')
    unmount()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(saveContent).not.toHaveBeenCalled()
  })

  it('la barre d’outils applique la mise en forme', async () => {
    installApi(textToDocJson('Texte'))
    render(<SceneEditor nodeId={7} />)
    await screen.findByTestId('editor-content')
    expect(screen.getByTestId('tb-bold')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('tb-undo')).toBeDisabled()
    expect(screen.getByRole('toolbar', { name: 'Mise en forme' })).toBeInTheDocument()
  })
})
