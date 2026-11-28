import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import '@renderer/i18n'
import { DEFAULT_AI_SETTINGS, type AiState, type AiStreamEvent } from '@shared/ai'
import { AiAssistDialog } from '@renderer/features/ai/AiAssistDialog'
import { buildCommands } from '@renderer/features/commands/commands'
import { setCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import i18n from '@renderer/i18n'
import { useAiAssistStore } from '@renderer/store/ai-assist-store'
import { useAiStore } from '@renderer/store/ai-store'
import { useProjectStore } from '@renderer/store/project-store'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

let streamHandler: ((event: AiStreamEvent) => void) | null
let api: { ai: Record<string, Mock> }
let editor: Editor

const READY: AiState = {
  settings: { ...DEFAULT_AI_SETTINGS, enabled: true, ollamaModel: 'gemma3:12b' },
  key: { stored: false, persisted: false, secureStorage: true },
  projectEnabled: true,
  remote: false,
  blocked: null
}

// ProseMirror interroge la géométrie du DOM, que jsdom n'implémente pas.
beforeEach(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }
  const rects = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList
  document.elementFromPoint = () => null

  streamHandler = null
  api = {
    ai: {
      assist: vi.fn(async () => ok(null)),
      cancel: vi.fn(async () => ok(null)),
      chat: vi.fn(async () => ok(null)),
      onStream: vi.fn((handler: (event: AiStreamEvent) => void) => {
        streamHandler = handler
        return () => {
          streamHandler = null
        }
      })
    }
  }
  window.imagina = api as unknown as typeof window.imagina
  useAiStore.setState({ state: READY, dialogOpen: false, messages: [], streaming: false })
  useAiAssistStore.getState().reset()
  useProjectStore.setState({ project: { path: '/p' }, noticeKey: null } as never)

  editor = new Editor({
    element: document.createElement('div'),
    extensions: createEditorExtensions({ isFrenchTypographyEnabled: () => false }),
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Avant.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Il fait nuit sur la gare.' }] }
      ]
    }
  })
  setCurrentEditor(editor)
})

afterEach(() => {
  setCurrentEditor(null)
  editor.destroy()
})

const emit = (event: AiStreamEvent): void => {
  act(() => streamHandler?.(event))
}
const blocks = (): string[] => editor.state.doc.content.content.map((n) => n.textContent)

/** Sélectionne « Il fait nuit sur la gare. » (le deuxième paragraphe). */
function selectSecond(): void {
  const start = editor.state.doc.child(0).nodeSize + 1
  const end = start + 'Il fait nuit sur la gare.'.length
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, start, end))
  )
}
function open(task: 'rephrase' | 'describe'): boolean {
  let opened = false
  act(() => {
    opened = useAiAssistStore.getState().openFor(task)
  })
  return opened
}
const requestId = (): string =>
  (api.ai['assist']!.mock.calls[0]![0] as { requestId: string }).requestId
type Payload = { type: 'delta'; text: string } | { type: 'done' } | { type: 'error'; code: string }
const send = (event: Payload): void => emit({ ...event, requestId: requestId() })

describe('Reformuler la sélection', () => {
  it('sans sélection : la fenêtre ne s’ouvre pas et l’auteur est prévenu', () => {
    editor.commands.setTextSelection(3)
    render(<AiAssistDialog />)
    open('rephrase')
    expect(screen.queryByTestId('ai-assist')).toBeNull()
    expect(useProjectStore.getState().noticeKey).toBe('notices.aiSelectText')
  })

  it('montre le texte qui sera envoyé et n’envoie rien avant « Proposer »', () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Reformuler la sélection')
    expect(screen.getByTestId('ai-assist-source')).toHaveValue('Il fait nuit sur la gare.')
    // Le passage est en lecture seule : ce qui est montré est ce qui part.
    expect(screen.getByTestId('ai-assist-source')).toHaveAttribute('readonly')
    expect(screen.getByTestId('ai-assist-where')).toHaveTextContent('sur cet ordinateur')
    expect(api.ai['assist']).not.toHaveBeenCalled()
    // Pas de bouton d'application tant qu'il n'y a pas de proposition.
    expect(screen.queryByTestId('ai-assist-replace')).toBeNull()
  })

  it('un fournisseur distant est nommé dans la fenêtre', () => {
    useAiStore.setState({
      state: {
        ...READY,
        remote: true,
        settings: { ...READY.settings, provider: 'openrouter', openrouterModel: 'm/x' }
      }
    })
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    expect(screen.getByTestId('ai-assist-where')).toHaveTextContent('openrouter.ai')
  })

  it('parcours : proposer, voir la réponse arriver, remplacer, annuler d’un seul geste', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.change(screen.getByTestId('ai-assist-instruction'), {
      target: { value: 'plus sombre' }
    })
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalledTimes(1))
    expect(api.ai['assist']).toHaveBeenCalledWith({
      requestId: expect.any(String),
      task: 'rephrase',
      text: 'Il fait nuit sur la gare.',
      instruction: 'plus sombre'
    })

    send({ type: 'delta', text: 'La nuit ' })
    send({ type: 'delta', text: 'écrase la gare.' })
    expect(screen.getByTestId('ai-assist-proposal')).toHaveTextContent('La nuit écrase la gare.')
    // Pendant la réponse, on peut seulement l'arrêter : rien à appliquer.
    expect(screen.getByTestId('ai-assist-stop')).toBeInTheDocument()
    expect(screen.queryByTestId('ai-assist-replace')).toBeNull()
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.'])

    send({ type: 'done' })
    expect(screen.getByTestId('ai-assist-status')).toHaveTextContent('Proposition prête')
    // Prête, mais pas appliquée : le document n'a pas bougé.
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.'])

    fireEvent.click(screen.getByTestId('ai-assist-replace'))
    expect(blocks()).toEqual(['Avant.', 'La nuit écrase la gare.'])
    expect(screen.queryByTestId('ai-assist')).toBeNull()
    expect(useProjectStore.getState().noticeKey).toBe('notices.aiApplied')

    editor.commands.undo()
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.'])
  })

  it('« Insérer après » garde le passage d’origine', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'Variante.' })
    send({ type: 'done' })
    fireEvent.click(screen.getByTestId('ai-assist-insert'))
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.', 'Variante.'])
  })

  it('refuser ferme la fenêtre sans toucher au texte', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'Variante.' })
    send({ type: 'done' })
    fireEvent.click(screen.getByTestId('ai-assist-close'))
    expect(screen.queryByTestId('ai-assist')).toBeNull()
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.'])
  })

  it('Échap ferme et interrompt la réponse en cours', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'Début' })
    fireEvent.keyDown(screen.getByTestId('ai-assist'), { key: 'Escape' })
    expect(screen.queryByTestId('ai-assist')).toBeNull()
    await waitFor(() => expect(api.ai['cancel']).toHaveBeenCalledWith(requestId()))
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.'])
  })

  it('« Arrêter » jette la réponse partielle : elle ne peut pas être appliquée', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'Début tronqu' })
    fireEvent.click(screen.getByTestId('ai-assist-stop'))
    await waitFor(() => expect(api.ai['cancel']).toHaveBeenCalled())
    expect(screen.queryByTestId('ai-assist-proposal')).toBeNull()
    expect(screen.queryByTestId('ai-assist-replace')).toBeNull()
    expect(screen.getByTestId('ai-assist-propose')).toBeEnabled()
  })

  it('une erreur en cours de route : message en français, rien d’applicable', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'Début' })
    send({ type: 'error', code: 'ai-unreachable' })
    expect(screen.getByTestId('ai-assist-error')).toHaveTextContent('ne répond pas')
    expect(screen.queryByTestId('ai-assist-replace')).toBeNull()
    expect(blocks()).toEqual(['Avant.', 'Il fait nuit sur la gare.'])
  })

  it('une réponse vide n’est pas une proposition', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'done' })
    expect(screen.getByTestId('ai-assist-error')).toHaveTextContent('rien proposé')
    expect(screen.queryByTestId('ai-assist-replace')).toBeNull()
  })

  it('si le texte a changé depuis l’envoi, rien n’est appliqué', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'Variante.' })
    send({ type: 'done' })
    // Le texte visé change pendant que la fenêtre est ouverte.
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.child(0).nodeSize + 1, 'Soudain, ')
    })
    fireEvent.click(screen.getByTestId('ai-assist-replace'))
    expect(screen.getByTestId('ai-assist-error')).toHaveTextContent('Le texte a changé')
    expect(blocks()).toEqual(['Avant.', 'Soudain, Il fait nuit sur la gare.'])
    expect(screen.getByTestId('ai-assist')).toBeInTheDocument()
  })

  it('un passage trop long est refusé avant tout envoi', () => {
    const long = 'a'.repeat(12_001)
    editor.commands.setContent({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: long }] }]
    })
    editor.commands.selectAll()
    render(<AiAssistDialog />)
    open('rephrase')
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    expect(screen.getByTestId('ai-assist-error')).toHaveTextContent('trop long')
    expect(api.ai['assist']).not.toHaveBeenCalled()
  })
})

describe('Aider à décrire', () => {
  it('sans sélection : on écrit ses notes, la proposition s’insère au curseur', async () => {
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 3)
    render(<AiAssistDialog />)
    expect(open('describe')).toBe(true)
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Aider à décrire')
    const source = screen.getByTestId('ai-assist-source')
    expect(source).not.toHaveAttribute('readonly')
    expect(source).toHaveValue('')
    // Rien à envoyer tant que les notes sont vides.
    expect(screen.getByTestId('ai-assist-propose')).toBeDisabled()

    fireEvent.change(source, { target: { value: 'une cuisine, odeur de pain' } })
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    expect(api.ai['assist']).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'describe', text: 'une cuisine, odeur de pain' })
    )
    send({ type: 'delta', text: 'Le pain tiédissait dans la cuisine.' })
    send({ type: 'done' })
    expect(screen.queryByTestId('ai-assist-replace')).toBeNull()
    fireEvent.click(screen.getByTestId('ai-assist-insert'))
    expect(blocks()).toEqual([
      'Avant.',
      'Il fait nuit sur la gare.',
      'Le pain tiédissait dans la cuisine.'
    ])
  })

  it('avec une sélection, elle sert d’ébauche (modifiable) et peut être remplacée', async () => {
    selectSecond()
    render(<AiAssistDialog />)
    open('describe')
    const source = screen.getByTestId('ai-assist-source')
    expect(source).toHaveValue('Il fait nuit sur la gare.')
    fireEvent.change(source, { target: { value: 'Il fait nuit sur la gare, pluie.' } })
    fireEvent.click(screen.getByTestId('ai-assist-propose'))
    await waitFor(() => expect(api.ai['assist']).toHaveBeenCalled())
    send({ type: 'delta', text: 'La pluie battait les quais déserts.' })
    send({ type: 'done' })
    fireEvent.click(screen.getByTestId('ai-assist-replace'))
    expect(blocks()).toEqual(['Avant.', 'La pluie battait les quais déserts.'])
  })
})

describe('commandes et disponibilité', () => {
  it('si l’IA n’est pas prête, on mène l’auteur aux réglages (la fenêtre ne s’ouvre pas)', () => {
    useAiStore.setState({ state: { ...READY, blocked: 'ai-disabled' } })
    selectSecond()
    render(<AiAssistDialog />)
    expect(open('rephrase')).toBe(false)
    expect(screen.queryByTestId('ai-assist')).toBeNull()
  })

  it('la palette propose les deux commandes, qui ouvrent la fenêtre', () => {
    const commands = buildCommands(i18n.t.bind(i18n))
    const rephrase = commands.find((c) => c.id === 'ai-rephrase')!
    const describe = commands.find((c) => c.id === 'ai-describe')!
    expect(rephrase.label).toBe('Reformuler la sélection (IA)…')
    expect(describe.label).toBe('Aider à décrire (IA)…')
    selectSecond()
    render(<AiAssistDialog />)
    act(() => rephrase.run())
    expect(screen.getByTestId('ai-assist')).toBeInTheDocument()
  })

  it('ouvrir l’aide interrompt une conversation libre en cours', () => {
    useAiStore.setState({ streaming: true, messages: [{ role: 'assistant', content: 'Bo' }] })
    selectSecond()
    render(<AiAssistDialog />)
    // Pas de réponse de conversation en cours côté main dans ce test : on vérifie la fermeture.
    useAiStore.setState({ dialogOpen: true })
    open('rephrase')
    expect(useAiStore.getState().dialogOpen).toBe(false)
  })
})
