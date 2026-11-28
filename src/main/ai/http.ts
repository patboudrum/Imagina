import { AppError } from '@shared/errors'
import type { FetchLike } from './provider'

/** Code d'erreur applicatif correspondant à une réponse HTTP en échec. */
export function errorForStatus(status: number): AppError {
  if (status === 401 || status === 403) return new AppError('ai-auth')
  if (status === 402) return new AppError('ai-credits')
  if (status === 404) return new AppError('ai-model-missing')
  if (status === 429) return new AppError('ai-rate-limit')
  return new AppError('ai-failed')
}

/**
 * Appel HTTP : jamais de redirection suivie (une clé d'API ne doit pas partir vers un autre
 * serveur), échec réseau → `ai-unreachable`, annulation relayée telle quelle.
 */
export async function request(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit & { signal: AbortSignal }
): Promise<Response> {
  let response: Response
  try {
    response = await fetchImpl(url, { ...init, redirect: 'error' })
  } catch (error) {
    if (init.signal.aborted) throw error
    throw new AppError('ai-unreachable')
  }
  if (!response.ok) {
    // Le corps n'est pas lu : il pourrait contenir du texte envoyé ; on n'en garde rien.
    void response.body?.cancel().catch(() => undefined)
    throw errorForStatus(response.status)
  }
  return response
}

/** Lit un corps de réponse ligne par ligne (UTF-8, lignes coupées entre deux paquets recollées). */
export async function* readLines(
  body: ReadableStream<Uint8Array> | null,
  signal: AbortSignal
): AsyncGenerator<string, void, void> {
  if (!body) throw new AppError('ai-failed')
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  const onAbort = (): void => void reader.cancel().catch(() => undefined)
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>
      try {
        chunk = await reader.read()
      } catch (error) {
        if (signal.aborted) throw error
        throw new AppError('ai-unreachable')
      }
      if (chunk.done) {
        // Flux interrompu par une annulation : on propage la raison, pas une « réponse tronquée ».
        if (signal.aborted) throw signal.reason
        break
      }
      buffer += decoder.decode(chunk.value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        yield buffer.slice(0, newline).replace(/\r$/, '')
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
      }
      // Garde-fou : une « ligne » démesurée n'est pas une réponse de modèle.
      if (buffer.length > 1_000_000) throw new AppError('ai-failed')
    }
    buffer += decoder.decode()
    if (buffer.trim() !== '') yield buffer.replace(/\r$/, '')
  } finally {
    signal.removeEventListener('abort', onAbort)
    reader.releaseLock()
  }
}
