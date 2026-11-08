import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import '@renderer/i18n'
import { setCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import { GrammarDialog } from '@renderer/features/editor/GrammarDialog'
import { GrammarIssueMenu } from '@renderer/features/editor/GrammarIssueMenu'
import { GrammarPanel } from '@renderer/features/editor/GrammarPanel'
import type { LocatedIssue } from '@renderer/features/editor/grammar-blocks'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useGrammarStore } from '@renderer/store/grammar-store'
import type { GrammarIssue, GrammarState } from '@shared/grammar'

function state(extra: Partial<GrammarState> = {}): GrammarState {
  return {
    projectEnabled: true,
    status: 'ready',
    epoch: 1,
    words: [],
    ignoredRules: [],
    options: {},
    ...extra
  }
}

function issue(extra: Partial<GrammarIssue> = {}): GrammarIssue {
  return {
    kind: 'grammar',
    start: 3,
    end: 7,
    text: 'suit',
    ruleId: 'g2__conj_je',
    category: 'conj',
    message: 'Conjugaison erronée.',
    suggestions: ['suis'],
    url: '',
    ...extra
  }
}

type GrammarApi = {
  state: ReturnType<typeof vi.fn>
  check: ReturnType<typeof vi.fn>
  suggest: ReturnType<typeof vi.fn>
  setEnabled: ReturnType<typeof vi.fn>
  addWord: ReturnType<typeof vi.fn>
  removeWord: ReturnType<typeof vi.fn>
  ignoreRule: ReturnType<typeof vi.fn>
  reactivateRule: ReturnType<typeof vi.fn>
  setOptions: ReturnType<typeof vi.fn>
}

function installApi(initial: GrammarState = state()): GrammarApi {
  const api: GrammarApi = {
    state: vi.fn(async () => ({ ok: true, data: initial })),
    check: vi.fn(async () => ({ ok: true, data: { epoch: 1, results: [] } })),
    suggest: vi.fn(async () => ({ ok: true, data: ['poisson', 'poison'] })),
    setEnabled: vi.fn(async (enabled: boolean) => ({
      ok: true,
      data: state({ projectEnabled: enabled })
    })),
    addWord: vi.fn(async (word: string) => ({
      ok: true,
      data: state({ words: [{ id: 1, word, source: 'user', createdAt: 'x' }] })
    })),
    removeWord: vi.fn(async () => ({ ok: true, data: state() })),
    ignoreRule: vi.fn(async (ruleId: string) => ({
      ok: true,
      data: state({ ignoredRules: [{ ruleId, createdAt: 'x' }] })
    })),
    reactivateRule: vi.fn(async () => ({ ok: true, data: state() })),
    setOptions: vi.fn(async (options: Record<string, boolean>) => ({
      ok: true,
      data: state({ options })
    }))
  }
  window.imagina = { grammar: api } as unknown as typeof window.imagina
  return api
}

beforeEach(() => {
  useGrammarStore.getState().reset()
  useEditorSettings.setState({ grammarEnabled: true })
})

afterEach(() => {
  setCurrentEditor(null)
})

describe('GrammarPanel', () => {
  it('attend le chargement de l’état du projet', () => {
    installApi()
    render(<GrammarPanel />)
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
  })

  it('liste les remarques de la scène et indique leur nombre', () => {
    installApi()
    useGrammarStore.setState({
      state: state(),
      sceneIssues: [
        { issue: issue(), from: 4, to: 8 },
        {
          issue: issue({
            kind: 'spelling',
            ruleId: 'spelling',
            category: '',
            text: 'poisonn',
            suggestions: []
          }),
          from: 20,
          to: 27
        }
      ]
    })
    render(<GrammarPanel />)
    expect(screen.getByTestId('grammar-count')).toHaveTextContent('2 remarques dans cette scène')
    const rows = screen.getAllByTestId('grammar-issue')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('Conjugaison erronée.')).toBeInTheDocument()
    expect(
      within(rows[1]!).getByText('« poisonn » est inconnu du dictionnaire.')
    ).toBeInTheDocument()
  })

  it('affiche « aucune remarque » ou « désactivée » selon les réglages', () => {
    installApi()
    useGrammarStore.setState({ state: state(), sceneIssues: [] })
    const { rerender } = render(<GrammarPanel />)
    expect(screen.getByTestId('grammar-none')).toBeInTheDocument()
    act(() => useGrammarStore.setState({ state: state({ projectEnabled: false }) }))
    rerender(<GrammarPanel />)
    expect(screen.getByTestId('grammar-off')).toBeInTheDocument()
  })

  it('le réglage global se change localement, celui du projet passe par le processus principal', async () => {
    const api = installApi()
    useGrammarStore.setState({ state: state() })
    render(<GrammarPanel />)
    fireEvent.click(screen.getByTestId('grammar-global-toggle'))
    expect(useEditorSettings.getState().grammarEnabled).toBe(false)
    expect(api.setEnabled).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('grammar-project-toggle'))
    await waitFor(() => expect(api.setEnabled).toHaveBeenCalledWith(false))
    await waitFor(() => expect(useGrammarStore.getState().state?.projectEnabled).toBe(false))
  })

  it('signale un correcteur injoignable', () => {
    installApi()
    useGrammarStore.setState({ state: state(), unavailable: true })
    render(<GrammarPanel />)
    expect(screen.getByTestId('grammar-unavailable')).toBeInTheDocument()
  })

  it('applique la première suggestion dans l’éditeur', () => {
    installApi()
    const editor = new Editor({
      element: document.createElement('div'),
      extensions: createEditorExtensions(),
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Je suit là.' }] }]
      }
    })
    setCurrentEditor(editor)
    const located: LocatedIssue = { issue: issue(), from: 4, to: 8 }
    useGrammarStore.setState({ state: state(), sceneIssues: [located] })
    render(<GrammarPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer par « suis »' }))
    expect(editor.getText()).toBe('Je suis là.')
    editor.destroy()
  })

  it('ne remplace rien si le texte a changé entre-temps', () => {
    installApi()
    const editor = new Editor({
      element: document.createElement('div'),
      extensions: createEditorExtensions(),
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Je suit là.' }] }]
      }
    })
    setCurrentEditor(editor)
    // Position périmée : le texte à cet endroit n'est plus « suit ».
    useGrammarStore.setState({ state: state(), sceneIssues: [{ issue: issue(), from: 1, to: 5 }] })
    render(<GrammarPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer par « suis »' }))
    expect(editor.getText()).toBe('Je suit là.')
    editor.destroy()
  })

  it('ouvre le dialogue du dictionnaire', () => {
    installApi()
    useGrammarStore.setState({ state: state() })
    render(<GrammarPanel />)
    fireEvent.click(screen.getByTestId('grammar-open-dialog'))
    expect(useGrammarStore.getState().dialogOpen).toBe(true)
  })
})

describe('GrammarDialog', () => {
  it('ajoute puis retire un mot du dictionnaire', async () => {
    const api = installApi()
    useGrammarStore.setState({ state: state(), dialogOpen: true })
    render(<GrammarDialog />)
    expect(screen.getByTestId('grammar-words-empty')).toBeInTheDocument()
    const add = screen.getByTestId('grammar-word-add')
    expect(add).toBeDisabled()
    fireEvent.change(screen.getByTestId('grammar-word-input'), { target: { value: ' Zarvolk ' } })
    fireEvent.click(add)
    await waitFor(() => expect(api.addWord).toHaveBeenCalledWith('Zarvolk'))
    expect(await screen.findByText('Zarvolk')).toBeInTheDocument()
    expect(screen.getByTestId('grammar-word-input')).toHaveValue('')
    fireEvent.click(screen.getByTestId('grammar-word-remove-1'))
    await waitFor(() => expect(api.removeWord).toHaveBeenCalledWith(1))
    expect(await screen.findByTestId('grammar-words-empty')).toBeInTheDocument()
  })

  it("affiche l'erreur d'un ajout refusé et conserve la saisie", async () => {
    const api = installApi()
    api.addWord.mockResolvedValue({ ok: false, error: { code: 'invalid-input' } })
    useGrammarStore.setState({ state: state(), dialogOpen: true })
    render(<GrammarDialog />)
    fireEvent.change(screen.getByTestId('grammar-word-input'), { target: { value: '123' } })
    fireEvent.click(screen.getByTestId('grammar-word-add'))
    expect(await screen.findByRole('alert')).toHaveTextContent('ne sont pas valides')
    expect(screen.getByTestId('grammar-word-input')).toHaveValue('123')
  })

  it('réactive une règle ignorée', async () => {
    const api = installApi()
    useGrammarStore.setState({
      state: state({ ignoredRules: [{ ruleId: 'g2__conj_je', createdAt: 'x' }] }),
      dialogOpen: true
    })
    render(<GrammarDialog />)
    expect(screen.getByText('g2__conj_je')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('grammar-rule-reactivate'))
    await waitFor(() => expect(api.reactivateRule).toHaveBeenCalledWith('g2__conj_je'))
    expect(await screen.findByTestId('grammar-rules-empty')).toBeInTheDocument()
  })

  it('active et coupe des catégories de contrôle (seuls les écarts sont envoyés)', async () => {
    const api = installApi()
    useGrammarStore.setState({ state: state(), dialogOpen: true })
    render(<GrammarDialog />)
    expect(screen.getByTestId('grammar-option-conj')).toBeChecked() // actif par défaut
    expect(screen.getByTestId('grammar-option-redon1')).not.toBeChecked()
    fireEvent.click(screen.getByTestId('grammar-option-redon1'))
    await waitFor(() => expect(api.setOptions).toHaveBeenCalledWith({ redon1: true }))
    await waitFor(() => expect(screen.getByTestId('grammar-option-redon1')).toBeChecked())
    fireEvent.click(screen.getByTestId('grammar-option-bs'))
    await waitFor(() =>
      expect(api.setOptions).toHaveBeenLastCalledWith({ redon1: true, bs: false })
    )
  })

  it('se ferme avec Échap et reste invisible tant qu’il est fermé', () => {
    installApi()
    useGrammarStore.setState({ state: state(), dialogOpen: false })
    const { rerender } = render(<GrammarDialog />)
    expect(screen.queryByTestId('grammar-dialog')).toBeNull()
    act(() => useGrammarStore.setState({ dialogOpen: true }))
    rerender(<GrammarDialog />)
    fireEvent.keyDown(screen.getByTestId('grammar-dialog'), { key: 'Escape' })
    expect(useGrammarStore.getState().dialogOpen).toBe(false)
  })
})

describe('GrammarIssueMenu', () => {
  function editorWith(text: string): Editor {
    return new Editor({
      element: document.createElement('div'),
      extensions: createEditorExtensions(),
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
    })
  }

  it('propose les suggestions de grammaire, ignore ici ou pour tout le projet', async () => {
    const api = installApi()
    useGrammarStore.setState({ state: state() })
    const editor = editorWith('Je suit là.')
    const onClose = vi.fn()
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: issue(), from: 4, to: 8 }, x: 5, y: 5 }}
        onClose={onClose}
      />
    )
    expect(screen.getByTestId('context-menu-header')).toHaveTextContent('Conjugaison erronée.')
    expect(screen.getByRole('menuitem', { name: 'suis' })).toBeInTheDocument()
    expect(screen.queryByTestId('menu-add-word')).toBeNull()
    fireEvent.click(screen.getByTestId('menu-ignore-rule'))
    await waitFor(() => expect(api.ignoreRule).toHaveBeenCalledWith('g2__conj_je'))
    editor.destroy()
  })

  it('remplace le texte signalé par la suggestion choisie', () => {
    installApi()
    useGrammarStore.setState({ state: state() })
    const editor = editorWith('Je suit là.')
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: issue(), from: 4, to: 8 }, x: 5, y: 5 }}
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByTestId('menu-suggest-0'))
    expect(editor.getText()).toBe('Je suis là.')
    editor.destroy()
  })

  it("charge les suggestions d'orthographe et permet d'ajouter le mot au dictionnaire", async () => {
    const api = installApi()
    useGrammarStore.setState({ state: state() })
    const spelling = issue({
      kind: 'spelling',
      ruleId: 'spelling',
      category: '',
      text: 'poisonn',
      suggestions: []
    })
    const editor = editorWith('Du poisonn frais.')
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: spelling, from: 4, to: 11 }, x: 5, y: 5 }}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByTestId('context-menu-header')).toHaveTextContent(
      '« poisonn » est inconnu du dictionnaire.'
    )
    expect(await screen.findByRole('menuitem', { name: 'poisson' })).toBeInTheDocument()
    expect(api.suggest).toHaveBeenCalledWith('poisonn')
    fireEvent.click(screen.getByTestId('menu-add-word'))
    await waitFor(() => expect(api.addWord).toHaveBeenCalledWith('poisonn'))
    editor.destroy()
  })

  it('« ignorer cette remarque » ne l’ignore que pour cette occurrence', () => {
    installApi()
    useGrammarStore.setState({ state: state() })
    const editor = editorWith('Je suit là.')
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: issue(), from: 4, to: 8 }, x: 5, y: 5 }}
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByTestId('menu-ignore-once'))
    expect(useGrammarStore.getState().isIgnored(issue())).toBe(true)
    expect(useGrammarStore.getState().isIgnored(issue({ text: 'autre' }))).toBe(false)
    editor.destroy()
  })

  it('refuse de remplacer un texte qui a changé depuis', () => {
    installApi()
    useGrammarStore.setState({ state: state() })
    const editor = editorWith('Je suit là.')
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: issue(), from: 1, to: 5 }, x: 5, y: 5 }}
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByTestId('menu-suggest-0'))
    expect(editor.getText()).toBe('Je suit là.')
    editor.destroy()
  })

  it('donne le focus au menu pendant le chargement, puis à la première suggestion', async () => {
    const api = installApi()
    let resolve: (value: unknown) => void = () => undefined
    api.suggest.mockReturnValue(new Promise((r) => (resolve = r)))
    useGrammarStore.setState({ state: state() })
    const spelling = issue({
      kind: 'spelling',
      ruleId: 'spelling',
      category: '',
      text: 'poisonn',
      suggestions: []
    })
    const editor = editorWith('Du poisonn frais.')
    const onClose = vi.fn()
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: spelling, from: 4, to: 11 }, x: 5, y: 5 }}
        onClose={onClose}
      />
    )
    const menu = screen.getByRole('menu')
    expect(screen.getByText('Recherche de suggestions…')).toBeInTheDocument()
    expect(screen.queryByTestId('menu-add-word')).toBeNull() // pas d'action avant les suggestions
    expect(menu).toHaveFocus()
    await act(async () => resolve({ ok: true, data: ['poisson'] }))
    expect(screen.getByTestId('menu-suggest-0')).toHaveFocus()
    // Échap ferme le menu aussi depuis le focus du menu lui-même.
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    editor.destroy()
  })

  it('indique l’absence de suggestion', async () => {
    const api = installApi()
    api.suggest.mockResolvedValue({ ok: true, data: [] })
    useGrammarStore.setState({ state: state() })
    const spelling = issue({
      kind: 'spelling',
      ruleId: 'spelling',
      category: '',
      text: 'xqzv',
      suggestions: []
    })
    const editor = editorWith('Un xqzv.')
    render(
      <GrammarIssueMenu
        editor={editor}
        request={{ located: { issue: spelling, from: 4, to: 8 }, x: 5, y: 5 }}
        onClose={vi.fn()}
      />
    )
    expect(await screen.findByText('Aucune suggestion')).toBeInTheDocument()
    editor.destroy()
  })
})

describe('grammar-store', () => {
  it("charge l'état du projet et s'active seulement s'il est chargé et autorisé", async () => {
    installApi(state({ projectEnabled: true }))
    expect(useGrammarStore.getState().isActive()).toBe(false)
    await useGrammarStore.getState().load()
    expect(useGrammarStore.getState().isActive()).toBe(true)
    useEditorSettings.setState({ grammarEnabled: false })
    expect(useGrammarStore.getState().isActive()).toBe(false)
    useEditorSettings.setState({ grammarEnabled: true })
    await useGrammarStore.getState().setProjectEnabled(false)
    expect(useGrammarStore.getState().isActive()).toBe(false)
  })

  it('conserve l’état précédent et note l’erreur quand une action échoue', async () => {
    const api = installApi(state())
    await useGrammarStore.getState().load()
    api.ignoreRule.mockResolvedValue({ ok: false, error: { code: 'limit-reached' } })
    await useGrammarStore.getState().ignoreRule('r')
    expect(useGrammarStore.getState().errorCode).toBe('limit-reached')
    expect(useGrammarStore.getState().state?.ignoredRules).toEqual([])
  })

  it('reset efface tout (changement de projet)', async () => {
    installApi(state({ words: [{ id: 1, word: 'a', source: 'user', createdAt: 'x' }] }))
    await useGrammarStore.getState().load()
    useGrammarStore.getState().ignoreOccurrence(issue())
    useGrammarStore.getState().reset()
    const s = useGrammarStore.getState()
    expect(s.state).toBeNull()
    expect(s.ignoredOccurrences.size).toBe(0)
  })

  it("l'époque ne recule jamais", async () => {
    installApi(state({ epoch: 5 }))
    await useGrammarStore.getState().load()
    useGrammarStore.getState().setEpoch(3)
    expect(useGrammarStore.getState().state?.epoch).toBe(5)
    useGrammarStore.getState().setEpoch(8)
    expect(useGrammarStore.getState().state?.epoch).toBe(8)
  })
})
