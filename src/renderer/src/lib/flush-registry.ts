/**
 * Registre des « enregistrements en attente » : chaque éditeur déclare sa fonction de flush.
 * Appelé avant de fermer un projet ou la fenêtre, pour ne jamais perdre de texte.
 */
type FlushFn = () => Promise<void>

const flushers = new Set<FlushFn>()

export function registerFlush(fn: FlushFn): () => void {
  flushers.add(fn)
  return () => {
    flushers.delete(fn)
  }
}

export async function flushAll(): Promise<void> {
  await Promise.allSettled([...flushers].map((fn) => fn()))
}
