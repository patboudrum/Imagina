import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_AI_SETTINGS, type AiSettings, type AiState, type AiStreamEvent } from '@shared/ai'
import { AiDialog } from '@renderer/features/ai/AiDialog'
import { AiPage } from '@renderer/features/settings/AiPage'
import { useAiStore } from '@renderer/store/ai-store'
import { useProjectStore } from '@renderer/store/project-store'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

let settings: AiSettings
let keyStored: boolean
let projectEnabled: boolean
let streamHandler: ((event: AiStreamEvent) => void) | null
let api: { ai: Record<string, Mock> }

function snapshot(): AiState {
  const remote = settings.provider === 'openrouter'
  const model = remote ? settings.openrouterModel : settings.ollamaModel
  const blocked = !settings.enabled
    ? 'ai-disabled'
    : !projectEnabled
      ? 'ai-disabled'
      : remote && !settings.remoteConsent
        ? 'ai-consent-required'
        : model === '' || (remote && !keyStored)
          ? 'ai-not-configured'
          : null
  return {
    settings: { ...settings },
    key: { stored: keyStored, persisted: keyStored, secureStorage: true },
    projectEnabled,
    remote,
    blocked
  }
}

function install(): void {
  settings = { ...DEFAULT_AI_SETTINGS }
  keyStored = false
  projectEnabled = true
  streamHandler = null
  api = {
    ai: {
      state: vi.fn(async () => ok(snapshot())),
      updateSettings: vi.fn(async (patch: Partial<AiSettings>) => {
        if (patch.provider && patch.provider !== settings.provider) settings.remoteConsent = false
        settings = { ...settings, ...patch }
        return ok(snapshot())
      }),
      setKey: vi.fn(async () => {
        keyStored = true
        return ok(snapshot())
      }),
      clearKey: vi.fn(async () => {
        keyStored = false
        return ok(snapshot())
      }),
      setProjectEnabled: vi.fn(async (enabled: boolean) => {
        projectEnabled = enabled
        return ok(snapshot())
      }),
      models: vi.fn(async () =>
        ok([
          { id: 'llama3:8b', name: 'llama3:8b', free: true },
          { id: 'mistral:7b', name: 'mistral:7b', free: true }
        ])
      ),
      chat: vi.fn(async () => ok(null)),
      cancel: vi.fn(async () => ok(null)),
      onStream: vi.fn((handler: (event: AiStreamEvent) => void) => {
        streamHandler = handler
        return () => {
          streamHandler = null
        }
      })
    }
  }
  window.imagina = api as unknown as typeof window.imagina
}

const emit = (event: AiStreamEvent): void => {
  act(() => streamHandler?.(event))
}

beforeEach(() => {
  install()
  useAiStore.setState({
    state: null,
    models: [],
    modelsStatus: 'idle',
    errorCode: null,
    dialogOpen: false,
    messages: [],
    streaming: false,
    chatErrorCode: null
  })
  useProjectStore.setState({ project: { path: '/p' } } as never)
})

describe('Paramètres › Assistant IA', () => {
  it("l'IA est coupée par défaut : seul l'interrupteur est proposé", async () => {
    render(<AiPage />)
    const toggle = await screen.findByTestId('settings-ai-enabled')
    expect(toggle).not.toBeChecked()
    expect(screen.queryByTestId('settings-ai-provider')).toBeNull()
    expect(screen.getByTestId('settings-ai-status')).toHaveTextContent('désactivé')
  })

  it('Ollama : active, détecte les modèles, choisit le modèle', async () => {
    render(<AiPage />)
    fireEvent.click(await screen.findByTestId('settings-ai-enabled'))
    await waitFor(() => expect(api.ai['updateSettings']).toHaveBeenCalledWith({ enabled: true }))
    expect(await screen.findByTestId('settings-ai-url')).toHaveValue('http://127.0.0.1:11434')
    // Local : ni consentement ni clé.
    expect(screen.queryByTestId('settings-ai-consent')).toBeNull()
    expect(screen.queryByTestId('settings-ai-key')).toBeNull()

    fireEvent.click(screen.getByTestId('settings-ai-detect'))
    expect(await screen.findByTestId('settings-ai-models-result')).toHaveTextContent('2 modèles')

    const model = screen.getByTestId('settings-ai-model')
    fireEvent.change(model, { target: { value: 'llama3:8b' } })
    fireEvent.blur(model)
    await waitFor(() =>
      expect(api.ai['updateSettings']).toHaveBeenLastCalledWith({ ollamaModel: 'llama3:8b' })
    )
    await waitFor(() => expect(screen.getByTestId('settings-ai-status')).toHaveTextContent('Prêt'))
  })

  it('une adresse invalide est refusée sans rien enregistrer', async () => {
    settings.enabled = true
    render(<AiPage />)
    const url = await screen.findByTestId('settings-ai-url')
    fireEvent.change(url, { target: { value: 'ftp://exemple' } })
    fireEvent.blur(url)
    expect(url).toHaveAttribute('aria-invalid', 'true')
    expect(api.ai['updateSettings']).not.toHaveBeenCalled()
  })

  it('OpenRouter : consentement explicite, clé saisie puis effacée du champ, jamais affichée', async () => {
    settings = { ...settings, enabled: true, provider: 'openrouter', openrouterModel: 'a/b' }
    render(<AiPage />)
    const consent = await screen.findByTestId('settings-ai-consent')
    expect(consent).not.toBeChecked()
    expect(screen.getByTestId('settings-ai-status')).toHaveTextContent('accord')
    // Sans accord, aucune connexion pour lister les modèles.
    expect(screen.getByTestId('settings-ai-detect')).toBeDisabled()

    fireEvent.click(consent)
    await waitFor(() =>
      expect(api.ai['updateSettings']).toHaveBeenCalledWith({ remoteConsent: true })
    )

    const key = screen.getByTestId('settings-ai-key') as HTMLInputElement
    expect(key.type).toBe('password')
    fireEvent.change(key, { target: { value: 'sk-or-v1-abcdef123456' } })
    fireEvent.click(screen.getByTestId('settings-ai-key-save'))
    await waitFor(() => expect(api.ai['setKey']).toHaveBeenCalledWith('sk-or-v1-abcdef123456'))
    await waitFor(() => expect(key.value).toBe(''))
    expect(document.body.textContent).not.toContain('sk-or-v1-abcdef123456')
    expect(screen.getByTestId('settings-ai-key-state')).toHaveTextContent('chiffrée')
    await waitFor(() => expect(screen.getByTestId('settings-ai-status')).toHaveTextContent('Prêt'))

    fireEvent.click(screen.getByTestId('settings-ai-key-remove'))
    await waitFor(() => expect(api.ai['clearKey']).toHaveBeenCalled())
    await waitFor(() =>
      expect(screen.getByTestId('settings-ai-key-state')).toHaveTextContent('Aucune clé')
    )
  })

  it('une clé de format invalide ne part pas', async () => {
    settings = { ...settings, enabled: true, provider: 'openrouter', remoteConsent: true }
    render(<AiPage />)
    const key = await screen.findByTestId('settings-ai-key')
    fireEvent.change(key, { target: { value: 'avec des espaces' } })
    fireEvent.click(screen.getByTestId('settings-ai-key-save'))
    expect(key).toHaveAttribute('aria-invalid', 'true')
    expect(api.ai['setKey']).not.toHaveBeenCalled()
  })

  it('le réglage par projet coupe l’IA pour ce projet seulement', async () => {
    settings.enabled = true
    render(<AiPage />)
    const toggle = await screen.findByTestId('settings-ai-project')
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    await waitFor(() => expect(api.ai['setProjectEnabled']).toHaveBeenCalledWith(false))
    await waitFor(() =>
      expect(screen.getByTestId('settings-ai-status')).toHaveTextContent('coupé pour ce projet')
    )
  })

  it('sans projet ouvert, le réglage par projet est remplacé par une explication', async () => {
    useProjectStore.setState({ project: null } as never)
    render(<AiPage />)
    await screen.findByTestId('settings-ai-enabled')
    expect(screen.queryByTestId('settings-ai-project')).toBeNull()
  })
})

describe("Fenêtre de l'assistant", () => {
  async function openDialog(): Promise<void> {
    settings = { ...settings, enabled: true, ollamaModel: 'llama3:8b' }
    await useAiStore.getState().load()
    act(() => useAiStore.getState().openDialog())
  }

  it('annonce que tout reste sur l’ordinateur, et ne joint pas le manuscrit', async () => {
    render(<AiDialog />)
    await openDialog()
    expect(await screen.findByTestId('ai-where')).toHaveTextContent(
      'rien n’est envoyé sur Internet'
    )
    expect(screen.getByTestId('ai-dialog')).toHaveTextContent('le manuscrit n’est pas joint')
  })

  it('un fournisseur distant est nommé en toutes lettres', async () => {
    render(<AiDialog />)
    settings = {
      ...settings,
      enabled: true,
      provider: 'openrouter',
      remoteConsent: true,
      openrouterModel: 'a/b'
    }
    keyStored = true
    await useAiStore.getState().load()
    act(() => useAiStore.getState().openDialog())
    expect(await screen.findByTestId('ai-where')).toHaveTextContent('envoyés à openrouter.ai')
  })

  it('envoie le message et affiche la réponse au fur et à mesure', async () => {
    render(<AiDialog />)
    await openDialog()
    const input = await screen.findByTestId('ai-input')
    fireEvent.change(input, { target: { value: 'Un nom de ville ?' } })
    fireEvent.click(screen.getByTestId('ai-send'))
    await waitFor(() => expect(api.ai['chat']).toHaveBeenCalledTimes(1))
    const sent = api.ai['chat']!.mock.calls[0]![0] as { requestId: string; messages: unknown[] }
    expect(sent.messages).toEqual([{ role: 'user', content: 'Un nom de ville ?' }])
    expect(screen.getByTestId('ai-msg-user')).toHaveTextContent('Un nom de ville ?')
    expect(screen.getByTestId('ai-stop')).toBeInTheDocument()

    emit({ requestId: sent.requestId, type: 'delta', text: 'Havre' })
    emit({ requestId: sent.requestId, type: 'delta', text: 'brume' })
    expect(screen.getByTestId('ai-msg-assistant')).toHaveTextContent('Havrebrume')
    // Un événement d'une autre requête est ignoré.
    emit({ requestId: 'autre', type: 'delta', text: 'INTRUS' })
    expect(screen.getByTestId('ai-msg-assistant')).not.toHaveTextContent('INTRUS')

    emit({ requestId: sent.requestId, type: 'done' })
    expect(await screen.findByTestId('ai-send')).toBeInTheDocument()
    expect(streamHandler).toBeNull() // plus à l'écoute

    // La suite de la conversation renvoie l'historique.
    fireEvent.change(screen.getByTestId('ai-input'), { target: { value: 'Et une rivière ?' } })
    fireEvent.keyDown(screen.getByTestId('ai-input'), { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(api.ai['chat']).toHaveBeenCalledTimes(2))
    const second = api.ai['chat']!.mock.calls[1]![0] as { messages: Array<{ role: string }> }
    expect(second.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  })

  it('« Arrêter » interrompt la réponse et la marque', async () => {
    render(<AiDialog />)
    await openDialog()
    fireEvent.change(await screen.findByTestId('ai-input'), { target: { value: 'Raconte' } })
    fireEvent.click(screen.getByTestId('ai-send'))
    await waitFor(() => expect(api.ai['chat']).toHaveBeenCalled())
    const { requestId } = api.ai['chat']!.mock.calls[0]![0] as { requestId: string }
    emit({ requestId, type: 'delta', text: 'Il était' })
    fireEvent.click(screen.getByTestId('ai-stop'))
    await waitFor(() => expect(api.ai['cancel']).toHaveBeenCalledWith(requestId))
    expect(screen.getByTestId('ai-msg-assistant')).toHaveTextContent('Il était')
    expect(screen.getByTestId('ai-msg-assistant')).toHaveTextContent('réponse interrompue')
    expect(screen.getByTestId('ai-send')).toBeInTheDocument()
  })

  it('une erreur du service est expliquée en français', async () => {
    render(<AiDialog />)
    await openDialog()
    fireEvent.change(await screen.findByTestId('ai-input'), { target: { value: 'Bonjour' } })
    fireEvent.click(screen.getByTestId('ai-send'))
    await waitFor(() => expect(api.ai['chat']).toHaveBeenCalled())
    const { requestId } = api.ai['chat']!.mock.calls[0]![0] as { requestId: string }
    emit({ requestId, type: 'error', code: 'ai-unreachable' })
    expect(await screen.findByTestId('ai-error')).toHaveTextContent('ne répond pas')
    // Le message vide de l'assistant n'est pas laissé à l'écran.
    expect(screen.queryByTestId('ai-msg-assistant')).toBeNull()
  })

  it("quand le processus principal refuse la demande (consentement retiré), l'auteur voit pourquoi", async () => {
    render(<AiDialog />)
    await openDialog()
    api.ai['chat']!.mockResolvedValueOnce({ ok: false, error: { code: 'ai-consent-required' } })
    fireEvent.change(await screen.findByTestId('ai-input'), { target: { value: 'Bonjour' } })
    fireEvent.click(screen.getByTestId('ai-send'))
    expect(await screen.findByTestId('ai-error')).toHaveTextContent('acceptez d’abord')
    expect(screen.queryByTestId('ai-msg-assistant')).toBeNull()
  })

  it('Échap ferme la fenêtre ; « Nouvelle conversation » efface', async () => {
    render(<AiDialog />)
    await openDialog()
    fireEvent.change(await screen.findByTestId('ai-input'), { target: { value: 'Bonjour' } })
    fireEvent.click(screen.getByTestId('ai-send'))
    await waitFor(() => expect(api.ai['chat']).toHaveBeenCalled())
    const { requestId } = api.ai['chat']!.mock.calls[0]![0] as { requestId: string }
    emit({ requestId, type: 'done' })
    fireEvent.click(await screen.findByTestId('ai-clear'))
    expect(useAiStore.getState().messages).toEqual([])
    fireEvent.keyDown(screen.getByTestId('ai-dialog'), { key: 'Escape' })
    expect(screen.queryByTestId('ai-dialog')).toBeNull()
  })
})
