/** Validation des entrées de l'interface pour les statistiques (le processus principal ne se fie à rien). */
import { AppError } from './errors'
import { isDay, type TextScope } from './stats'
import { parseNodeId } from './validation'

/** Date limite : un jour AAAA-MM-JJ, ou null / chaîne vide pour la retirer. */
export function parseDeadline(value: unknown): string | null {
  if (value === null || value === '') return null
  if (!isDay(value)) throw new AppError('invalid-input')
  return value
}

export function parseTextScope(value: unknown): TextScope {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const scope = value as Record<string, unknown>
  if (scope['kind'] === 'project') return { kind: 'project' }
  if (scope['kind'] === 'node') return { kind: 'node', id: parseNodeId(scope['id']) }
  throw new AppError('invalid-input')
}

/** Taille maximale d'un export CSV (caractères) : un journal de dix ans reste très en dessous. */
export const MAX_CSV_CHARS = 20_000_000

export interface CsvExportInput {
  /** Nom de fichier proposé (sans dossier). */
  fileName: string
  content: string
}

export function parseCsvExport(value: unknown): CsvExportInput {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const input = value as Record<string, unknown>
  const { fileName, content } = input
  if (typeof fileName !== 'string' || typeof content !== 'string')
    throw new AppError('invalid-input')
  if (content.length > MAX_CSV_CHARS) throw new AppError('invalid-input')
  // Un nom proposé, jamais un chemin : on garde un nom de fichier simple se terminant par .csv.
  const clean = Array.from(fileName)
    .map((ch) => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? '_' : ch))
    .join('')
    .trim()
    .slice(0, 120)
  return { fileName: /\.csv$/iu.test(clean) ? clean : `${clean || 'statistiques'}.csv`, content }
}
