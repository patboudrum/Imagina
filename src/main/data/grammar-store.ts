import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import {
  MAX_DICTIONARY_WORD_LENGTH,
  MAX_DICTIONARY_WORDS,
  dictionaryTokens,
  normalizeDictionaryWord,
  type DictionaryWord,
  type IgnoredRule
} from '@shared/grammar'

/** Dictionnaire personnel et règles ignorées d'un projet (correction française, phase 5). */

const MAX_RULES = 5_000
const MAX_RULE_ID_LENGTH = 200

interface WordRow {
  id: number
  word: string
  source: 'user' | 'world'
  created_at: string
}

function toWord(row: WordRow): DictionaryWord {
  return { id: row.id, word: row.word, source: row.source, createdAt: row.created_at }
}

export function listWords(db: DatabaseSync): DictionaryWord[] {
  const rows = db
    .prepare(
      'SELECT id, word, source, created_at FROM dictionary_word ORDER BY word COLLATE NOCASE, word'
    )
    .all() as unknown as WordRow[]
  return rows.map(toWord)
}

/**
 * Ajoute un mot (ou une expression) au dictionnaire. Un mot déjà présent n'est pas dupliqué :
 * la demande réussit sans rien changer. Une saisie sans aucun mot exploitable est refusée.
 */
export function addWord(
  db: DatabaseSync,
  raw: string,
  now: Date,
  source: 'user' | 'world' = 'user'
): void {
  const word = normalizeDictionaryWord(raw).normalize('NFC')
  if (word.length === 0 || word.length > MAX_DICTIONARY_WORD_LENGTH) {
    throw new AppError('invalid-input')
  }
  if (dictionaryTokens(word).length === 0) throw new AppError('invalid-input')
  const count = db.prepare('SELECT COUNT(*) AS n FROM dictionary_word').get() as { n: number }
  if (count.n >= MAX_DICTIONARY_WORDS) throw new AppError('limit-reached')
  db.prepare(
    'INSERT OR IGNORE INTO dictionary_word (word, source, created_at) VALUES (?, ?, ?)'
  ).run(word, source, now.toISOString())
}

export function removeWord(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM dictionary_word WHERE id = ?').run(id)
}

export function listIgnoredRules(db: DatabaseSync): IgnoredRule[] {
  const rows = db
    .prepare('SELECT rule_id, created_at FROM ignored_rule ORDER BY created_at, rule_id')
    .all() as unknown as Array<{ rule_id: string; created_at: string }>
  return rows.map((r) => ({ ruleId: r.rule_id, createdAt: r.created_at }))
}

export function ignoreRule(db: DatabaseSync, ruleId: string, now: Date): void {
  if (ruleId.length === 0 || ruleId.length > MAX_RULE_ID_LENGTH) throw new AppError('invalid-input')
  const count = db.prepare('SELECT COUNT(*) AS n FROM ignored_rule').get() as { n: number }
  if (count.n >= MAX_RULES) throw new AppError('limit-reached')
  db.prepare('INSERT OR IGNORE INTO ignored_rule (rule_id, created_at) VALUES (?, ?)').run(
    ruleId,
    now.toISOString()
  )
}

export function reactivateRule(db: DatabaseSync, ruleId: string): void {
  db.prepare('DELETE FROM ignored_rule WHERE rule_id = ?').run(ruleId)
}
