import { OPENROUTER_BASE_URL, type AiModelInfo } from '@shared/ai'
import { AppError } from '@shared/errors'
import { readLines, request } from './http'
import type { AiChatOptions, AiProvider, FetchLike } from './provider'

/**
 * OpenRouter (clé d'API personnelle) : protocole « chat completions » compatible OpenAI, réponse en
 * flux SSE. L'adresse est fixe ; la clé n'est envoyée qu'à ce serveur.
 */
export class OpenRouterProvider implements AiProvider {
  readonly id = 'openrouter' as const

  constructor(
    private readonly apiKey: string | null,
    private readonly fetchImpl: FetchLike
  ) {}

  async listModels(signal: AbortSignal): Promise<AiModelInfo[]> {
    // La liste des modèles est publique : aucune clé n'est envoyée.
    const response = await request(this.fetchImpl, `${OPENROUTER_BASE_URL}/models`, {
      method: 'GET',
      signal
    })
    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new AppError('ai-failed')
    }
    const list = (data as { data?: unknown }).data
    if (!Array.isArray(list)) throw new AppError('ai-failed')
    return list
      .map((m): AiModelInfo | null => {
        const item = m as { id?: unknown; name?: unknown; pricing?: { prompt?: unknown } }
        if (typeof item.id !== 'string' || item.id === '') return null
        return {
          id: item.id,
          name: typeof item.name === 'string' && item.name !== '' ? item.name : item.id,
          free: item.pricing?.prompt === '0' || item.pricing?.prompt === 0
        }
      })
      .filter((m): m is AiModelInfo => m !== null)
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  async *chat({ model, messages, signal }: AiChatOptions): AsyncGenerator<string, void, void> {
    if (!this.apiKey) throw new AppError('ai-not-configured')
    const response = await request(this.fetchImpl, `${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`
      },
      body: JSON.stringify({ model, messages, stream: true }),
      signal
    })
    let finished = false
    for await (const line of readLines(response.body, signal)) {
      // Lignes vides et commentaires SSE (« : OPENROUTER PROCESSING ») : à ignorer.
      if (line === '' || line.startsWith(':')) continue
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') {
        finished = true
        continue
      }
      let event: {
        error?: { code?: unknown }
        choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }>
      }
      try {
        event = JSON.parse(payload)
      } catch {
        throw new AppError('ai-failed')
      }
      if (event.error !== undefined) {
        const code = event.error.code
        throw new AppError(
          code === 401 || code === 403
            ? 'ai-auth'
            : code === 402
              ? 'ai-credits'
              : code === 429
                ? 'ai-rate-limit'
                : code === 404
                  ? 'ai-model-missing'
                  : 'ai-failed'
        )
      }
      for (const choice of event.choices ?? []) {
        const text = choice.delta?.content
        if (typeof text === 'string' && text !== '') yield text
        if (choice.finish_reason !== null && choice.finish_reason !== undefined) finished = true
      }
    }
    if (!finished) throw new AppError('ai-failed')
  }
}
