import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import type { SnapshotDetail, SnapshotInfo, SnapshotReason } from '@shared/project'

/** Instantanés : copies datées du texte d'une scène. Jamais modifiés, supprimés à la demande. */

interface SnapshotRow {
  id: number
  node_id: number
  label: string
  reason: SnapshotReason
  word_count: number
  created_at: string
}

function toInfo(r: SnapshotRow): SnapshotInfo {
  return {
    id: r.id,
    nodeId: r.node_id,
    label: r.label,
    reason: r.reason,
    wordCount: r.word_count,
    createdAt: r.created_at
  }
}

/** Copie le texte actuel d'un nœud. À appeler dans une transaction. */
export function createSnapshot(
  db: DatabaseSync,
  nodeId: number,
  label: string,
  reason: SnapshotReason,
  now: Date
): SnapshotInfo {
  const node = db.prepare('SELECT content_json, word_count FROM node WHERE id = ?').get(nodeId) as
    { content_json: string; word_count: number } | undefined
  if (!node) throw new AppError('node-not-found')
  const res = db
    .prepare(
      `INSERT INTO snapshot (node_id, label, reason, content_json, word_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(nodeId, label, reason, node.content_json, node.word_count, now.toISOString())
  return getSnapshotInfo(db, Number(res.lastInsertRowid))
}

function getSnapshotInfo(db: DatabaseSync, id: number): SnapshotInfo {
  const row = db
    .prepare('SELECT id, node_id, label, reason, word_count, created_at FROM snapshot WHERE id = ?')
    .get(id) as SnapshotRow | undefined
  if (!row) throw new AppError('snapshot-not-found')
  return toInfo(row)
}

/** Instantanés d'un nœud, du plus récent au plus ancien. */
export function listSnapshots(db: DatabaseSync, nodeId: number): SnapshotInfo[] {
  const rows = db
    .prepare(
      `SELECT id, node_id, label, reason, word_count, created_at FROM snapshot
       WHERE node_id = ? ORDER BY created_at DESC, id DESC`
    )
    .all(nodeId) as unknown as SnapshotRow[]
  return rows.map(toInfo)
}

export function getSnapshot(db: DatabaseSync, id: number): SnapshotDetail {
  const row = db
    .prepare(
      `SELECT id, node_id, label, reason, word_count, created_at, content_json
       FROM snapshot WHERE id = ?`
    )
    .get(id) as (SnapshotRow & { content_json: string }) | undefined
  if (!row) throw new AppError('snapshot-not-found')
  return { ...toInfo(row), contentJson: row.content_json }
}

export function deleteSnapshot(db: DatabaseSync, id: number): void {
  const res = db.prepare('DELETE FROM snapshot WHERE id = ?').run(id)
  if (Number(res.changes) === 0) throw new AppError('snapshot-not-found')
}
