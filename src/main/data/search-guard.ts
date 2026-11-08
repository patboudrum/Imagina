import { runInNewContext } from 'node:vm'
import { AppError } from '@shared/errors'
import { SEARCH_LIMITS } from '@shared/search'

/**
 * Exécute un calcul de recherche avec un délai : une expression régulière à retour arrière
 * catastrophique (ex. `(a+)+$`) est interrompue par V8 au lieu de figer le processus principal
 * — donc toute l'application. Le délai s'applique à tout le code exécuté pendant l'appel,
 * y compris celui du processus principal appelé depuis le contexte isolé.
 */
export function runGuarded<T>(fn: () => T, timeoutMs: number = SEARCH_LIMITS.timeoutMs): T {
  let result!: T
  try {
    runInNewContext(
      'run()',
      {
        run: (): void => {
          result = fn()
        }
      },
      { timeout: timeoutMs }
    )
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      throw new AppError('search-timeout')
    }
    throw error
  }
  return result
}
