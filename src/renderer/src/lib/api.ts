import { AppError, type Result } from '@shared/errors'
import type { ImaginaApi } from '@shared/ipc'

/** API du processus principal ; absente hors Electron (tests unitaires sans simulation). */
export function api(): ImaginaApi {
  const bridge = window.imagina
  if (!bridge) throw new AppError('unknown', 'API indisponible')
  return bridge
}

/** Extrait la donnée d'un résultat IPC, ou lève l'erreur applicative correspondante. */
export function unwrap<T>(result: Result<T>): T {
  if (result.ok) return result.data
  throw new AppError(result.error.code)
}
