// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_SETTINGS, type AiSettings, type AiStreamEvent } from '@shared/ai'
import { AppError } from '@shared/errors'
import { AiService, SYSTEM_PROMPT } from '../../../src/main/ai/ai-service'
import type { FetchLike } from '../../../src/main/ai/provider'
import { SecretStore, type SecretCipher } from '../../../src/main/ai/secret-store'
import { ProjectSession } from '../../../src/main/data/project-session'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from '../data/helpers'

registerTmpCleanup()

const enc = new TextEncoder()
const ollamaReply = (...parts: string[]): Response =>
  new Response(
    parts
      .map((p) => JSON.stringify({ message: { content: p }, done: false }) + '\n')
      .concat(JSON.stringify({ message: { content: '' }, done: true }) + '\n')
      .join('')
  )

function setup(initial: Partial<AiSettings> = {}, respond?: () => Response | Promise<Response>) {
  const dir = tmpDir()
  let session: ProjectSession | null = ProjectSession.create(join(dir, 'p'), SAMPLE_PROJECT)
  let settings: AiSettings = { ...DEFAULT_AI_SETTINGS, ...initial }
  const events: AiStreamEvent[] = []
  const calls: Array<{ url: string; body: string }> = []
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, body: String(init?.body ?? '') })
    return (respond ?? (() => ollamaReply('Bon', 'jour')))()
  }
  const cipher: SecretCipher = {
    isAvailable: () => false,
    encrypt: (p) => Buffer.from(p),
    decrypt: (d) => d.toString()
  }
  const secrets = new SecretStore(join(dir, 'key.bin'), cipher)
  const service = new AiService({
    getSettings: () => settings,
    updateSettings: (patch) => (settings = { ...settings, ...patch }),
    secrets,
    currentSession: () => session,
    fetchImpl,
    emit: (e) => events.push(e)
  })
  return {
    service,
    events,
    calls,
    secrets,
    session: () => session!,
    closeProject: () => (session = null),
    settings: () => settings
  }
}

const READY: Partial<AiSettings> = { enabled: true, ollamaModel: 'llama3' }
const ask = (text = 'Une idée ?') => ({
  requestId: 'r1',
  messages: [{ role: 'user' as const, content: text }]
})
const codeOf = (fn: () => unknown): string => {
  try {
    fn()
    return 'aucune'
  } catch (error) {
    return error instanceof AppError ? error.code : 'autre'
  }
}
const until = async (predicate: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !predicate(); i++) await new Promise((r) => setTimeout(r, 5))
  expect(predicate()).toBe(true)
}

describe('AiService : garde-fous', () => {
  it('par défaut tout est coupé : aucun appel réseau, ni conversation ni liste de modèles', async () => {
    const t = setup()
    expect(t.service.getState().blocked).toBe('ai-disabled')
    expect(codeOf(() => t.service.startChat(ask()))).toBe('ai-disabled')
    await expect(t.service.listModels()).rejects.toMatchObject({ code: 'ai-disabled' })
    expect(t.calls).toEqual([])
  })

  it("le projet peut couper l'IA même si elle est activée globalement", () => {
    const t = setup(READY)
    expect(t.service.getState()).toMatchObject({ blocked: null, projectEnabled: true })
    const state = t.service.setProjectEnabled(false)
    expect(state).toMatchObject({ blocked: 'ai-disabled', projectEnabled: false })
    expect(codeOf(() => t.service.startChat(ask()))).toBe('ai-disabled')
    expect(t.calls).toEqual([])
    expect(t.service.setProjectEnabled(true).blocked).toBeNull()
  })

  it('une conversation exige un projet ouvert', () => {
    const t = setup(READY)
    t.closeProject()
    expect(codeOf(() => t.service.startChat(ask()))).toBe('no-project')
    expect(t.service.getState().projectEnabled).toBeNull()
    expect(codeOf(() => t.service.setProjectEnabled(false))).toBe('no-project')
  })

  it('Ollama sans modèle choisi : pas prêt', () => {
    const t = setup({ enabled: true })
    expect(t.service.getState().blocked).toBe('ai-not-configured')
  })

  it('un fournisseur distant exige consentement, puis clé, puis modèle', () => {
    const t = setup({ enabled: true, provider: 'openrouter' })
    expect(t.service.getState()).toMatchObject({ remote: true, blocked: 'ai-consent-required' })
    expect(codeOf(() => t.service.startChat(ask()))).toBe('ai-consent-required')
    t.service.updateSettings({ remoteConsent: true })
    expect(t.service.getState().blocked).toBe('ai-not-configured') // ni modèle ni clé
    t.service.updateSettings({ openrouterModel: 'a/b' })
    expect(t.service.getState().blocked).toBe('ai-not-configured') // pas de clé
    t.service.setKey('sk-or-v1-abcdef')
    expect(t.service.getState().blocked).toBeNull()
    expect(t.service.getState().key).toMatchObject({ stored: true })
    expect(t.calls).toEqual([])
    expect(t.service.clearKey().blocked).toBe('ai-not-configured')
  })

  it('un Ollama hors de cet ordinateur est distant : consentement requis', () => {
    const t = setup({ ...READY, ollamaUrl: 'http://192.168.1.20:11434' })
    expect(t.service.getState()).toMatchObject({ remote: true, blocked: 'ai-consent-required' })
  })

  it('changer de destination retire le consentement, y compris pour un autre Ollama', () => {
    const t = setup({
      ...READY,
      provider: 'openrouter',
      remoteConsent: true,
      openrouterModel: 'a/b'
    })
    t.service.updateSettings({ provider: 'ollama' })
    expect(t.settings().remoteConsent).toBe(false)
    t.service.updateSettings({ remoteConsent: true, ollamaUrl: 'http://192.168.1.20:11434' })
    expect(t.settings().remoteConsent).toBe(true) // demandé explicitement avec la nouvelle adresse
    t.service.updateSettings({ ollamaUrl: 'http://192.168.1.21:11434' })
    expect(t.settings().remoteConsent).toBe(false)
    // Un autre réglage ne touche pas au consentement.
    t.service.updateSettings({ remoteConsent: true })
    t.service.updateSettings({ ollamaModel: 'autre' })
    expect(t.settings().remoteConsent).toBe(true)
  })
})

describe('AiService : conversation', () => {
  it('diffuse la réponse morceau par morceau, avec les consignes en tête', async () => {
    const t = setup(READY)
    t.service.startChat(ask('Un titre ?'))
    await until(() => t.events.some((e) => e.type === 'done'))
    expect(t.events).toEqual([
      { requestId: 'r1', type: 'delta', text: 'Bon' },
      { requestId: 'r1', type: 'delta', text: 'jour' },
      { requestId: 'r1', type: 'done' }
    ])
    const sent = JSON.parse(t.calls[0]!.body)
    expect(sent.messages).toEqual([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: 'Un titre ?' }
    ])
    expect(t.calls[0]!.url).toBe('http://127.0.0.1:11434/api/chat')
  })

  it("n'envoie que ce que l'interface fournit : aucun texte du projet", async () => {
    const t = setup(READY)
    t.session().createNode({ kind: 'chapter', parentId: null, title: 'SECRET-DU-MANUSCRIT' })
    t.service.startChat(ask('Bonjour'))
    await until(() => t.events.some((e) => e.type === 'done'))
    expect(t.calls[0]!.body).not.toContain('SECRET-DU-MANUSCRIT')
  })

  it('une erreur réseau devient un événement avec son code', async () => {
    const t = setup(READY, () => new Response('', { status: 404 }))
    t.service.startChat(ask())
    await until(() => t.events.length > 0)
    expect(t.events).toEqual([{ requestId: 'r1', type: 'error', code: 'ai-model-missing' }])
  })

  it('annuler fait taire la réponse et libère le service', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const t = setup(READY, () => {
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          c.enqueue(
            enc.encode(JSON.stringify({ message: { content: 'début' }, done: false }) + '\n')
          )
          await gate
          c.enqueue(enc.encode(JSON.stringify({ message: { content: 'fin' }, done: false }) + '\n'))
          c.close()
        }
      })
      return new Response(body)
    })
    t.service.startChat(ask())
    await until(() => t.events.length === 1)
    t.service.cancel('r1')
    release()
    await new Promise((r) => setTimeout(r, 30))
    expect(t.events).toEqual([{ requestId: 'r1', type: 'delta', text: 'début' }])
  })

  it('annuler une autre requête que la courante ne fait rien', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const t = setup(READY, () => {
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          await gate
          c.enqueue(enc.encode(JSON.stringify({ message: { content: 'ok' }, done: true }) + '\n'))
          c.close()
        }
      })
      return new Response(body)
    })
    t.service.startChat(ask())
    t.service.cancel('autre')
    release()
    await until(() => t.events.some((e) => e.type === 'done'))
  })

  it('une nouvelle demande remplace la précédente ; couper l’IA interrompt la réponse', async () => {
    const t = setup(READY, () => new Response(new ReadableStream<Uint8Array>({ start() {} })))
    t.service.startChat(ask('première'))
    t.service.startChat({ requestId: 'r2', messages: [{ role: 'user', content: 'seconde' }] })
    t.service.updateSettings({ enabled: false })
    await new Promise((r) => setTimeout(r, 20))
    expect(t.events).toEqual([])
    expect(t.calls).toHaveLength(2)
  })

  it('la liste des modèles passe par le fournisseur choisi', async () => {
    const t = setup(READY, () => Response.json({ models: [{ name: 'llama3' }] }))
    expect((await t.service.listModels()).map((m) => m.id)).toEqual(['llama3'])
    expect(t.calls[0]!.url).toBe('http://127.0.0.1:11434/api/tags')
  })
})
