// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { OllamaProvider } from '../../../src/main/ai/ollama-provider'
import { OpenRouterProvider } from '../../../src/main/ai/openrouter-provider'
import type { FetchLike } from '../../../src/main/ai/provider'

const enc = new TextEncoder()

/** Réponse dont le corps arrive en morceaux donnés (coupés où l'on veut). */
function streamed(chunks: string[], status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c))
      controller.close()
    }
  })
  return new Response(body, { status })
}

function recorder(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fetchImpl: FetchLike = async (url, init = {}) => {
    calls.push({ url, init })
    return respond(url, init)
  }
  return { calls, fetchImpl }
}

async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let text = ''
  for await (const piece of gen) text += piece
  return text
}

const codeOf = async (fn: () => Promise<unknown>): Promise<string> => {
  try {
    await fn()
    return 'aucune'
  } catch (error) {
    return error instanceof AppError ? error.code : `autre:${String(error)}`
  }
}

const signal = (): AbortSignal => new AbortController().signal
const messages = [{ role: 'user' as const, content: 'Bonjour' }]

describe('OllamaProvider', () => {
  it('liste les modèles installés, triés', async () => {
    const { fetchImpl, calls } = recorder(() =>
      Response.json({ models: [{ name: 'mistral:7b' }, { name: 'llama3:8b' }, { x: 1 }] })
    )
    const models = await new OllamaProvider('http://127.0.0.1:11434', fetchImpl).listModels(
      signal()
    )
    expect(models.map((m) => m.id)).toEqual(['llama3:8b', 'mistral:7b'])
    expect(calls[0]?.url).toBe('http://127.0.0.1:11434/api/tags')
    expect(calls[0]?.init.redirect).toBe('error')
  })

  it('reconstitue la réponse même coupée au milieu d’une ligne ou d’un caractère', async () => {
    const lines =
      JSON.stringify({ message: { content: 'Il était ' }, done: false }) +
      '\n' +
      JSON.stringify({ message: { content: 'une fois… é' }, done: false }) +
      '\n' +
      JSON.stringify({ message: { content: '' }, done: true }) +
      '\n'
    // Coupe en plein milieu du « é » (2 octets) et d'une ligne.
    const bytes = enc.encode(lines)
    const cut = bytes.indexOf(0xc3) + 1
    const { fetchImpl, calls } = recorder(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(bytes.slice(0, 20))
              c.enqueue(bytes.slice(20, cut))
              c.enqueue(bytes.slice(cut))
              c.close()
            }
          })
        )
    )
    const provider = new OllamaProvider('http://127.0.0.1:11434', fetchImpl)
    const text = await collect(provider.chat({ model: 'llama3', messages, signal: signal() }))
    expect(text).toBe('Il était une fois… é')
    expect(calls[0]?.url).toBe('http://127.0.0.1:11434/api/chat')
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      model: 'llama3',
      messages,
      stream: true
    })
    expect(calls[0]?.init.headers).not.toHaveProperty('Authorization')
  })

  it('traduit les échecs en codes', async () => {
    const provider = (respond: () => Response | Promise<Response>) =>
      new OllamaProvider('http://127.0.0.1:11434', recorder(respond).fetchImpl)
    const chat = (p: OllamaProvider) => () =>
      collect(p.chat({ model: 'm', messages, signal: signal() }))
    expect(await codeOf(chat(provider(() => new Response('', { status: 404 }))))).toBe(
      'ai-model-missing'
    )
    expect(await codeOf(chat(provider(() => new Response('', { status: 500 }))))).toBe('ai-failed')
    expect(
      await codeOf(
        chat(
          provider(() => {
            throw new TypeError('fetch failed')
          })
        )
      )
    ).toBe('ai-unreachable')
    // Réponse coupée avant « done » : une réponse tronquée n'est pas présentée comme complète.
    expect(
      await codeOf(
        chat(
          provider(() =>
            streamed([JSON.stringify({ message: { content: 'x' }, done: false }) + '\n'])
          )
        )
      )
    ).toBe('ai-failed')
    expect(await codeOf(chat(provider(() => streamed(['pas du json\n']))))).toBe('ai-failed')
    expect(
      await codeOf(
        chat(provider(() => streamed([JSON.stringify({ error: 'model "x" not found' }) + '\n'])))
      )
    ).toBe('ai-model-missing')
  })

  it("une annulation est relayée telle quelle (pas de code d'erreur)", async () => {
    const controller = new AbortController()
    const { fetchImpl } = recorder(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(
                enc.encode(JSON.stringify({ message: { content: 'a' }, done: false }) + '\n')
              )
              // jamais fermé : la réponse « continue »
            }
          })
        )
    )
    const gen = new OllamaProvider('http://127.0.0.1:11434', fetchImpl).chat({
      model: 'm',
      messages,
      signal: controller.signal
    })
    expect((await gen.next()).value).toBe('a')
    controller.abort()
    const outcome = await gen.next().then(
      (r) => (r.done ? 'fini' : 'texte'),
      (e) => (e instanceof AppError ? 'code' : 'abandon')
    )
    expect(outcome).toBe('abandon')
  })
})

describe('OpenRouterProvider', () => {
  const sse = (obj: unknown): string => `data: ${JSON.stringify(obj)}\n\n`

  it('envoie la clé au chat, pas à la liste des modèles', async () => {
    const list = recorder(() =>
      Response.json({
        data: [
          { id: 'b/free-model', name: 'Gratuit', pricing: { prompt: '0' } },
          { id: 'a/payant', pricing: { prompt: '0.000001' } },
          { nope: true }
        ]
      })
    )
    const models = await new OpenRouterProvider('sk-secret-key', list.fetchImpl).listModels(
      signal()
    )
    expect(models).toEqual([
      { id: 'a/payant', name: 'a/payant', free: false },
      { id: 'b/free-model', name: 'Gratuit', free: true }
    ])
    expect(list.calls[0]?.url).toBe('https://openrouter.ai/api/v1/models')
    expect(JSON.stringify(list.calls[0]?.init)).not.toContain('sk-secret-key')

    const chat = recorder(() =>
      streamed([
        ': OPENROUTER PROCESSING\n\n',
        sse({ choices: [{ delta: { content: 'Bon' } }] }),
        sse({ choices: [{ delta: { content: 'jour' }, finish_reason: null }] }),
        sse({ choices: [{ delta: { content: '' }, finish_reason: 'stop' }] }),
        'data: [DONE]\n\n'
      ])
    )
    const text = await collect(
      new OpenRouterProvider('sk-secret-key', chat.fetchImpl).chat({
        model: 'a/payant',
        messages,
        signal: signal()
      })
    )
    expect(text).toBe('Bonjour')
    expect(chat.calls[0]?.url).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(chat.calls[0]?.init.headers).toMatchObject({ Authorization: 'Bearer sk-secret-key' })
    expect(chat.calls[0]?.init.redirect).toBe('error')
    expect(JSON.parse(String(chat.calls[0]?.init.body))).toEqual({
      model: 'a/payant',
      messages,
      stream: true
    })
  })

  it("sans clé, rien n'est envoyé", async () => {
    const { fetchImpl, calls } = recorder(() => streamed([]))
    const provider = new OpenRouterProvider(null, fetchImpl)
    expect(
      await codeOf(() => collect(provider.chat({ model: 'm', messages, signal: signal() })))
    ).toBe('ai-not-configured')
    expect(calls).toHaveLength(0)
  })

  it('traduit les échecs HTTP et les erreurs au milieu du flux', async () => {
    const chat = (respond: () => Response) => () =>
      collect(
        new OpenRouterProvider('sk-secret-key', recorder(respond).fetchImpl).chat({
          model: 'm',
          messages,
          signal: signal()
        })
      )
    expect(await codeOf(chat(() => new Response('', { status: 401 })))).toBe('ai-auth')
    expect(await codeOf(chat(() => new Response('', { status: 402 })))).toBe('ai-credits')
    expect(await codeOf(chat(() => new Response('', { status: 429 })))).toBe('ai-rate-limit')
    expect(await codeOf(chat(() => new Response('', { status: 404 })))).toBe('ai-model-missing')
    expect(await codeOf(chat(() => new Response('', { status: 502 })))).toBe('ai-failed')
    expect(
      await codeOf(
        chat(() =>
          streamed([sse({ choices: [{ delta: { content: 'a' } }] }), sse({ error: { code: 429 } })])
        )
      )
    ).toBe('ai-rate-limit')
    // Sans « [DONE] » ni fin de génération : tronquée.
    expect(
      await codeOf(chat(() => streamed([sse({ choices: [{ delta: { content: 'a' } }] })])))
    ).toBe('ai-failed')
  })
})
