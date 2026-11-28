import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Vrai si l'adresse demandée désigne exactement ce fichier.
 *
 * On compare les fichiers réels, pas les chaînes d'adresse : sous Windows, le dossier temporaire
 * peut être écrit en nom court (`C:\Users\JEAN-C~1\…`) alors que Chromium demande la page par son
 * nom long, et la casse peut différer. Une simple égalité de chaînes bloquerait alors le document
 * lui-même (`ERR_BLOCKED_BY_CLIENT`) et l'export PDF échouerait.
 */
export function isSameFile(requestUrl: string, file: string): boolean {
  if (!requestUrl.startsWith('file:')) return false
  try {
    const requested = realpathSync.native(fileURLToPath(requestUrl))
    const expected = realpathSync.native(file)
    return process.platform === 'win32'
      ? requested.toLowerCase() === expected.toLowerCase()
      : requested === expected
  } catch {
    // Adresse invalide, fichier absent ou inaccessible : on refuse.
    return false
  }
}
