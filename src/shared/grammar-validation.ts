import { AppError } from './errors'
import {
  MAX_CHECK_ITEMS,
  MAX_DICTIONARY_WORD_LENGTH,
  normalizeDictionaryWord,
  type CheckItem
} from './grammar'

/** Validation des entrées de la correction reçues de l'interface (jamais de confiance). */

const MAX_KEY_LENGTH = 100
const MAX_RULE_ID_LENGTH = 200
const MAX_SUGGEST_LENGTH = 100
/** Taille cumulée maximale d'une demande de vérification. */
const MAX_TOTAL_CHARS = 400_000

export function parseCheckItems(value: unknown): CheckItem[] {
  if (!Array.isArray(value) || value.length > MAX_CHECK_ITEMS) throw new AppError('invalid-input')
  let total = 0
  return value.map((raw) => {
    if (typeof raw !== 'object' || raw === null) throw new AppError('invalid-input')
    const item = raw as Record<string, unknown>
    const key = item['key']
    const text = item['text']
    if (typeof key !== 'string' || key.length === 0 || key.length > MAX_KEY_LENGTH) {
      throw new AppError('invalid-input')
    }
    if (typeof text !== 'string') throw new AppError('invalid-input')
    total += text.length
    if (total > MAX_TOTAL_CHARS) throw new AppError('invalid-input')
    return { key, text }
  })
}

export function parseDictionaryWord(value: unknown): string {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const word = normalizeDictionaryWord(value)
  if (word.length === 0 || word.length > MAX_DICTIONARY_WORD_LENGTH) {
    throw new AppError('invalid-input')
  }
  return word
}

export function parseRuleId(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_RULE_ID_LENGTH) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseSuggestWord(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > MAX_SUGGEST_LENGTH) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseOptions(value: unknown): Record<string, boolean> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  for (const v of Object.values(value)) {
    if (typeof v !== 'boolean') throw new AppError('invalid-input')
  }
  return value as Record<string, boolean>
}

export function parseBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new AppError('invalid-input')
  return value
}
