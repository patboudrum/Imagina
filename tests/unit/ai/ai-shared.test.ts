// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AI_SETTINGS,
  activeModel,
  isLoopbackHost,
  isRemote,
  normalizeOllamaUrl,
  parseAiSettingsPatch,
  parseApiKey,
  parseChatRequest,
  sanitizeAiSettings
} from '@shared/ai'
import { DEFAULT_APP_SETTINGS, sanitizeAppSettings } from '@shared/app-settings'
import { AppError } from '@shared/errors'

const code = (fn: () => unknown): string | null => {
  try {
    fn()
    return null
  } catch (error) {
    return error instanceof AppError ? error.code : 'autre'
  }
}

describe('IA : réglages', () => {
  it("l'IA est désactivée par défaut, sans consentement, sur Ollama local", () => {
    expect(DEFAULT_AI_SETTINGS).toMatchObject({
      enabled: false,
      provider: 'ollama',
      remoteConsent: false
    })
    expect(isRemote(DEFAULT_AI_SETTINGS)).toBe(false)
    expect(DEFAULT_APP_SETTINGS.ai).toEqual(DEFAULT_AI_SETTINGS)
  })

  it('une lecture de fichier corrompu retombe sur les défauts, valeur par valeur', () => {
    expect(sanitizeAiSettings(null)).toEqual(DEFAULT_AI_SETTINGS)
    expect(
      sanitizeAiSettings({
        enabled: 'oui',
        provider: 'chatgpt',
        ollamaUrl: 'ftp://x',
        ollamaModel: 12,
        remoteConsent: 1
      })
    ).toEqual(DEFAULT_AI_SETTINGS)
    const good = sanitizeAiSettings({
      enabled: true,
      provider: 'openrouter',
      openrouterModel: ' mistralai/mistral-small ',
      remoteConsent: true
    })
    expect(good).toMatchObject({
      enabled: true,
      provider: 'openrouter',
      openrouterModel: 'mistralai/mistral-small',
      remoteConsent: true
    })
    expect(sanitizeAppSettings({ backup: {} }).ai).toEqual(DEFAULT_AI_SETTINGS)
  })

  it('le fournisseur actif et son modèle', () => {
    expect(activeModel({ ...DEFAULT_AI_SETTINGS, ollamaModel: 'a', openrouterModel: 'b' })).toBe(
      'a'
    )
    expect(
      activeModel({
        ...DEFAULT_AI_SETTINGS,
        provider: 'openrouter',
        ollamaModel: 'a',
        openrouterModel: 'b'
      })
    ).toBe('b')
  })
})

describe('IA : adresse du serveur Ollama', () => {
  it('ramène l’adresse à son origine', () => {
    expect(normalizeOllamaUrl('http://127.0.0.1:11434/')).toBe('http://127.0.0.1:11434')
    expect(normalizeOllamaUrl(' http://localhost:11434 ')).toBe('http://localhost:11434')
    expect(normalizeOllamaUrl('https://ollama.exemple.fr')).toBe('https://ollama.exemple.fr')
  })

  it('refuse ce qui n’est pas une adresse http(s) simple', () => {
    for (const bad of [
      '',
      'localhost:11434',
      'ftp://x',
      'file:///etc/passwd',
      'http://user:pass@127.0.0.1:11434',
      'http://127.0.0.1:11434/api',
      'http://127.0.0.1:11434/?x=1',
      'http://127.0.0.1:11434/#a',
      42,
      'http://' + 'a'.repeat(300)
    ]) {
      expect(
        code(() => normalizeOllamaUrl(bad)),
        String(bad)
      ).toBe('invalid-input')
    }
  })

  it('reconnaît cet ordinateur ; tout le reste est distant', () => {
    for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]', '::1', 'LOCALHOST']) {
      expect(isLoopbackHost(host), host).toBe(true)
    }
    for (const host of ['192.168.1.5', 'ollama.local', 'openrouter.ai', '10.0.0.1']) {
      expect(isLoopbackHost(host), host).toBe(false)
    }
    expect(isRemote({ provider: 'ollama', ollamaUrl: 'http://192.168.1.5:11434' })).toBe(true)
    expect(isRemote({ provider: 'ollama', ollamaUrl: 'http://127.0.0.1:11434' })).toBe(false)
    expect(isRemote({ provider: 'openrouter', ollamaUrl: 'http://127.0.0.1:11434' })).toBe(true)
  })
})

describe('IA : validation des demandes', () => {
  it('une modification de réglages : champs connus, types stricts', () => {
    expect(parseAiSettingsPatch({ enabled: true, ollamaModel: ' llama3 ' })).toEqual({
      enabled: true,
      ollamaModel: 'llama3'
    })
    for (const bad of [
      null,
      [],
      { enabled: 'true' },
      { provider: 'autre' },
      { inconnu: 1 },
      { remoteConsent: 1 },
      { ollamaUrl: 'ftp://x' },
      { ollamaModel: 'a\nb' },
      { openrouterModel: 'x'.repeat(300) }
    ]) {
      expect(
        code(() => parseAiSettingsPatch(bad)),
        JSON.stringify(bad)
      ).toBe('invalid-input')
    }
  })

  it("une clé d'API : visible, sans espace, de longueur raisonnable", () => {
    expect(parseApiKey('  sk-or-v1-abcdef123456 ')).toBe('sk-or-v1-abcdef123456')
    for (const bad of [
      '',
      'court',
      'avec espace dedans',
      'clé-é-accentuée',
      'a\nb'.repeat(5),
      42,
      'k'.repeat(600)
    ]) {
      expect(
        code(() => parseApiKey(bad)),
        String(bad)
      ).toBe('invalid-input')
    }
  })

  it('une conversation : bornée et terminée par un message de l’auteur', () => {
    const ok = parseChatRequest({
      requestId: 'req_1',
      messages: [
        { role: 'user', content: 'Bonjour' },
        { role: 'assistant', content: 'Salut' },
        { role: 'user', content: 'Une idée de titre ?' }
      ]
    })
    expect(ok.messages).toHaveLength(3)
    const user = (content: string) => ({ role: 'user', content })
    for (const bad of [
      null,
      { requestId: 'a b', messages: [user('x')] },
      { requestId: 'r', messages: [] },
      { requestId: 'r', messages: [{ role: 'system', content: 'x' }] },
      { requestId: 'r', messages: [user('  ')] },
      { requestId: 'r', messages: [user('x'.repeat(20_001))] },
      { requestId: 'r', messages: Array.from({ length: 41 }, () => user('x')) },
      { requestId: 'r', messages: Array.from({ length: 5 }, () => user('x'.repeat(19_000))) },
      { requestId: 'r', messages: [user('x'), { role: 'assistant', content: 'y' }] }
    ]) {
      expect(
        code(() => parseChatRequest(bad)),
        JSON.stringify(bad).slice(0, 80)
      ).toBe('invalid-input')
    }
  })
})
