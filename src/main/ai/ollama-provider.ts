import type { AiModelInfo } from '@shared/ai'
import { AppError } from '@shared/errors'
import { readLines, request } from './http'
import type { AiChatOptions, AiProvider, FetchLike } from './provider'

/** Ollama (LLM local) : `/api/tags` pour les modèles, `/api/chat` en flux JSON ligne à ligne. */
export class OllamaProvider implements AiProvider {
  readonly id = 'ollama' as const

  constructor(
    private readonly baseUrl: string,
    private readonly fetchImpl: FetchLike
  ) {}

  async listModels(signal: AbortSignal): Promise<AiModelInfo[]> {
    const response = await request(this.fetchImpl, `${this.baseUrl}/api/tags`, {
      method: 'GET',
      signal
    })
    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new AppError('ai-failed')
    }
    const list = (data as { models?: unknown }).models
    if (!Array.isArray(list)) throw new AppError('ai-failed')
    return list
      .map((m): AiModelInfo | null => {
        const name = (m as { name?: unknown }).name
        return typeof name === 'string' && name !== '' ? { id: name, name, free: true } : null
      })
      .filter((m): m is AiModelInfo => m !== null)
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  async *chat({ model, messages, signal }: AiChatOptions): AsyncGenerator<string, void, void> {
    const response = await request(this.fetchImpl, `${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true }),
      signal
    })
    let finished = false
    for await (const line of readLines(response.body, signal)) {
      if (line.trim() === '') continue
      let event: { message?: { content?: unknown }; done?: unknown; error?: unknown }
      try {
        event = JSON.parse(line)
      } catch {
        throw new AppError('ai-failed')
      }
      if (event.error !== undefined) {
        // Ollama signale un modèle absent par un message d'erreur (statut 404 le plus souvent).
        throw new AppError(
          typeof event.error === 'string' && /not found/i.test(event.error)
            ? 'ai-model-missing'
            : 'ai-failed'
        )
      }
      const text = event.message?.content
      if (typeof text === 'string' && text !== '') yield text
      if (event.done === true) finished = true
    }
    if (!finished) throw new AppError('ai-failed')
  }
}
