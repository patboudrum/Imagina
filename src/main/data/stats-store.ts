/**
 * Statistiques : séances d'écriture, lecture du journal et des séances, textes à analyser.
 * SQL seulement ; les calculs (séries, moyennes, analyse du texte) sont dans `@shared`.
 */
import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import {
  STATS_LIMITS,
  type DailyEntry,
  type TextScope,
  type WritingSessionRecord
} from '@shared/stats'
import { planSession } from '@shared/stats-engine'

type Row = Record<string, unknown>

/**
 * Ajoute un enregistrement de texte à la séance en cours, ou en ouvre une. `dw` / `dc` sont les
 * écarts signés (mots, signes) de l'enregistrement. À appeler dans la transaction d'écriture.
 */
export function recordSession(
  db: DatabaseSync,
  now: Date,
  day: string,
  dw: number,
  dc: number
): void {
  const last = db
    .prepare('SELECT id, day, ended_at FROM writing_session ORDER BY id DESC LIMIT 1')
    .get() as { id: number; day: string; ended_at: string } | undefined
  const plan = planSession(last ? { endedAt: last.ended_at, day: last.day } : null, now, day)
  const stamp = now.toISOString()
  const added = [Math.max(dw, 0), Math.max(-dw, 0), Math.max(dc, 0), Math.max(-dc, 0)]

  if (plan.action === 'extend' && last) {
    db.prepare(
      `UPDATE writing_session SET ended_at = ?, active_seconds = active_seconds + ?,
         words_added = words_added + ?, words_removed = words_removed + ?,
         chars_added = chars_added + ?, chars_removed = chars_removed + ?
       WHERE id = ?`
    ).run(stamp, plan.creditSeconds, ...added, last.id)
    return
  }
  db.prepare(
    `INSERT INTO writing_session
       (day, started_at, ended_at, active_seconds, words_added, words_removed, chars_added, chars_removed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(day, stamp, stamp, plan.creditSeconds, ...added)
}

export function listDailyEntries(db: DatabaseSync): DailyEntry[] {
  const rows = db.prepare('SELECT * FROM writing_log ORDER BY day').all() as Row[]
  return rows.map((r) => ({
    day: r['day'] as string,
    wordsAdded: r['words_added'] as number,
    wordsRemoved: r['words_removed'] as number,
    charsAdded: r['chars_added'] as number,
    charsRemoved: r['chars_removed'] as number
  }))
}

/** Les séances les plus récentes, de la plus ancienne à la plus récente. */
export function listSessions(db: DatabaseSync): WritingSessionRecord[] {
  const rows = db
    .prepare('SELECT * FROM writing_session ORDER BY id DESC LIMIT ?')
    .all(STATS_LIMITS.sessions) as Row[]
  return rows.reverse().map((r) => ({
    id: r['id'] as number,
    day: r['day'] as string,
    startedAt: r['started_at'] as string,
    endedAt: r['ended_at'] as string,
    activeSeconds: r['active_seconds'] as number,
    wordsAdded: r['words_added'] as number,
    wordsRemoved: r['words_removed'] as number,
    charsAdded: r['chars_added'] as number,
    charsRemoved: r['chars_removed'] as number
  }))
}

/**
 * Textes enregistrés à analyser : tout le manuscrit hors corbeille, ou un élément et ce qu'il
 * contient. Lève `node-not-found` pour un élément absent ou à la corbeille.
 */
export function textsOfScope(db: DatabaseSync, scope: TextScope): string[] {
  let rows: Row[]
  if (scope.kind === 'project') {
    rows = db
      .prepare(
        "SELECT content_text FROM node WHERE trashed_at IS NULL AND content_text <> '' ORDER BY id"
      )
      .all() as Row[]
  } else {
    const root = db.prepare('SELECT id FROM node WHERE id = ? AND trashed_at IS NULL').get(scope.id)
    if (!root) throw new AppError('node-not-found')
    rows = db
      .prepare(
        `WITH RECURSIVE sub(id) AS (
           SELECT id FROM node WHERE id = ?
           UNION ALL
           SELECT n.id FROM node n JOIN sub ON n.parent_id = sub.id WHERE n.trashed_at IS NULL
         )
         SELECT n.content_text FROM node n JOIN sub ON n.id = sub.id
         WHERE n.content_text <> '' ORDER BY n.id`
      )
      .all(scope.id) as Row[]
  }
  return rows.map((r) => r['content_text'] as string)
}
