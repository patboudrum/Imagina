import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import type { ProjectStatus, ProjectTag } from '@shared/project'
import { LIMITS } from '@shared/validation'

/** Statuts d'avancement et étiquettes : listes personnalisables du projet. */

// ───────────────────────── Statuts ─────────────────────────

export function listStatuses(db: DatabaseSync): ProjectStatus[] {
  const rows = db
    .prepare('SELECT id, name, color, position FROM status ORDER BY position, id')
    .all() as unknown as ProjectStatus[]
  return rows.map((r) => ({ id: r.id, name: r.name, color: r.color, position: r.position }))
}

function assertStatus(db: DatabaseSync, id: number): void {
  if (!db.prepare('SELECT 1 AS x FROM status WHERE id = ?').get(id)) {
    throw new AppError('status-not-found')
  }
}

export function createStatus(db: DatabaseSync, name: string, color: string): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM status').get() as { n: number }
  if (count.n >= LIMITS.maxStatuses) throw new AppError('limit-reached')
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM status').get() as {
    p: number
  }
  db.prepare('INSERT INTO status (name, color, position) VALUES (?, ?, ?)').run(
    name,
    color,
    last.p + 1
  )
}

export function updateStatus(
  db: DatabaseSync,
  id: number,
  patch: { name?: string; color?: string }
): void {
  assertStatus(db, id)
  if (patch.name !== undefined)
    db.prepare('UPDATE status SET name = ? WHERE id = ?').run(patch.name, id)
  if (patch.color !== undefined) {
    db.prepare('UPDATE status SET color = ? WHERE id = ?').run(patch.color, id)
  }
}

/** Supprime un statut : les éléments qui l'utilisaient n'ont plus de statut (jamais supprimés). */
export function deleteStatus(db: DatabaseSync, id: number): void {
  assertStatus(db, id)
  db.prepare('DELETE FROM status WHERE id = ?').run(id)
}

/** Nouvel ordre des statuts : doit contenir exactement les statuts existants. */
export function reorderStatuses(db: DatabaseSync, ids: readonly number[]): void {
  const existing = listStatuses(db).map((s) => s.id)
  if (ids.length !== existing.length || !existing.every((id) => ids.includes(id))) {
    throw new AppError('invalid-input')
  }
  const update = db.prepare('UPDATE status SET position = ? WHERE id = ?')
  ids.forEach((id, position) => update.run(position, id))
}

// ───────────────────────── Étiquettes ─────────────────────────

export function listTags(db: DatabaseSync): ProjectTag[] {
  const rows = db
    .prepare('SELECT id, name, color FROM tag ORDER BY position, id')
    .all() as unknown as ProjectTag[]
  return rows.map((r) => ({ id: r.id, name: r.name, color: r.color }))
}

function assertTag(db: DatabaseSync, id: number): void {
  if (!db.prepare('SELECT 1 AS x FROM tag WHERE id = ?').get(id))
    throw new AppError('tag-not-found')
}

function assertTagNameFree(db: DatabaseSync, name: string, exceptId: number | null): void {
  const clash = db.prepare('SELECT id FROM tag WHERE name = ?').get(name) as
    { id: number } | undefined
  if (clash && clash.id !== exceptId) throw new AppError('label-exists')
}

export function createTag(db: DatabaseSync, name: string, color: string): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM tag').get() as { n: number }
  if (count.n >= LIMITS.maxTags) throw new AppError('limit-reached')
  assertTagNameFree(db, name, null)
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM tag').get() as { p: number }
  db.prepare('INSERT INTO tag (name, color, position) VALUES (?, ?, ?)').run(
    name,
    color,
    last.p + 1
  )
}

export function updateTag(
  db: DatabaseSync,
  id: number,
  patch: { name?: string; color?: string }
): void {
  assertTag(db, id)
  if (patch.name !== undefined) {
    assertTagNameFree(db, patch.name, id)
    db.prepare('UPDATE tag SET name = ? WHERE id = ?').run(patch.name, id)
  }
  if (patch.color !== undefined)
    db.prepare('UPDATE tag SET color = ? WHERE id = ?').run(patch.color, id)
}

/** Supprime une étiquette (retirée de tous les éléments, qui ne sont pas touchés). */
export function deleteTag(db: DatabaseSync, id: number): void {
  assertTag(db, id)
  db.prepare('DELETE FROM tag WHERE id = ?').run(id)
}

/** Remplace les étiquettes d'un élément. */
export function setNodeTags(db: DatabaseSync, nodeId: number, tagIds: readonly number[]): void {
  for (const id of tagIds) assertTag(db, id)
  db.prepare('DELETE FROM node_tag WHERE node_id = ?').run(nodeId)
  const insert = db.prepare('INSERT INTO node_tag (node_id, tag_id) VALUES (?, ?)')
  for (const id of tagIds) insert.run(nodeId, id)
}
