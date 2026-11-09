import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import type { TreeNode } from '@shared/outline-ops'
import type { NodeKind, NodeSummary } from '@shared/project'
import { countChars, countWords, docToPlainText } from '@shared/prosemirror-text'
import { recordSession } from './stats-store'
import { refreshNodeMentions } from './world-store'

/** Accès bas niveau aux nœuds du plan (lecture, ordre, contenu). Sans état, sans Electron. */

export type Row = Record<string, string | number | bigint | Uint8Array | null>

export interface NodeRow extends Row {
  id: number
  parent_id: number | null
  kind: NodeKind
  position: number
  title: string
  status_id: number | null
  word_count: number
  char_count: number
  word_goal: number | null
  synopsis: string
  pov: string
  location: string
  story_date: string
  trashed_at: string | null
  updated_at: string
}

export const NODE_SUMMARY_COLUMNS =
  'id, parent_id, kind, position, title, status_id, word_count, char_count, word_goal, synopsis, pov, location, story_date, trashed_at, updated_at'

/** Jour local au format AAAA-MM-JJ (le journal d'écriture suit le jour de l'auteur). */
export function localDay(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

export function toSummary(row: NodeRow, tagIds: number[]): NodeSummary {
  return {
    id: row.id,
    parentId: row.parent_id,
    kind: row.kind,
    position: row.position,
    title: row.title,
    statusId: row.status_id,
    wordCount: row.word_count,
    charCount: row.char_count,
    wordGoal: row.word_goal,
    synopsis: row.synopsis,
    pov: row.pov,
    location: row.location,
    storyDate: row.story_date,
    tagIds,
    trashed: row.trashed_at !== null,
    updatedAt: row.updated_at
  }
}

function tagsByNode(db: DatabaseSync): Map<number, number[]> {
  const rows = db
    .prepare('SELECT node_id, tag_id FROM node_tag ORDER BY tag_id')
    .all() as unknown as { node_id: number; tag_id: number }[]
  const map = new Map<number, number[]>()
  for (const r of rows) {
    const list = map.get(r.node_id) ?? []
    list.push(r.tag_id)
    map.set(r.node_id, list)
  }
  return map
}

export function listNodes(db: DatabaseSync): NodeSummary[] {
  const rows = db
    .prepare(
      `SELECT ${NODE_SUMMARY_COLUMNS} FROM node ORDER BY COALESCE(parent_id, 0), position, id`
    )
    .all() as unknown as NodeRow[]
  const tags = tagsByNode(db)
  return rows.map((r) => toSummary(r, tags.get(r.id) ?? []))
}

export function getRow(db: DatabaseSync, id: number): NodeRow {
  const row = db.prepare(`SELECT ${NODE_SUMMARY_COLUMNS} FROM node WHERE id = ?`).get(id) as
    NodeRow | undefined
  if (!row) throw new AppError('node-not-found')
  return row
}

export function getTagIds(db: DatabaseSync, nodeId: number): number[] {
  const rows = db
    .prepare('SELECT tag_id FROM node_tag WHERE node_id = ? ORDER BY tag_id')
    .all(nodeId) as unknown as { tag_id: number }[]
  return rows.map((r) => r.tag_id)
}

export function getSummary(db: DatabaseSync, id: number): NodeSummary {
  return toSummary(getRow(db, id), getTagIds(db, id))
}

/** Structure seule du plan (sans contenu) pour les règles de déplacement. */
export function treeNodes(db: DatabaseSync): TreeNode[] {
  const rows = db
    .prepare('SELECT id, parent_id, kind, position, trashed_at FROM node')
    .all() as unknown as Pick<NodeRow, 'id' | 'parent_id' | 'kind' | 'position' | 'trashed_at'>[]
  return rows.map((r) => ({
    id: r.id,
    parentId: r.parent_id,
    kind: r.kind,
    position: r.position,
    trashed: r.trashed_at !== null
  }))
}

/**
 * Renumérote les enfants actifs d'un parent : ils prennent les rangs 0..n-1 dans l'ordre donné.
 * Les éléments à la corbeille gardent leur rang (il sert à les remettre à leur place).
 */
export function renumber(
  db: DatabaseSync,
  parentId: number | null,
  activeIds: readonly number[]
): void {
  const all = db
    .prepare('SELECT id, position FROM node WHERE parent_id IS ?')
    .all(parentId) as unknown as { id: number; position: number }[]
  const current = new Map(all.map((n) => [n.id, n.position]))
  const update = db.prepare('UPDATE node SET position = ? WHERE id = ?')
  activeIds.forEach((id, position) => {
    if (current.has(id) && current.get(id) !== position) update.run(position, id)
  })
}

/** Identifiants des enfants non supprimés d'un parent, dans l'ordre du plan. */
export function activeChildIds(db: DatabaseSync, parentId: number | null): number[] {
  const rows = db
    .prepare(
      'SELECT id FROM node WHERE parent_id IS ? AND trashed_at IS NULL ORDER BY position, id'
    )
    .all(parentId) as unknown as { id: number }[]
  return rows.map((r) => r.id)
}

export interface ContentWrite {
  wordCount: number
  charCount: number
  changed: boolean
}

/**
 * Écrit le contenu d'un nœud : document, texte brut (index plein texte via déclencheurs) et
 * compteurs. `log` ajoute l'écart de mots au journal d'écriture du jour : vrai pour la frappe,
 * faux pour les opérations qui déplacent du texte sans en écrire (fusion, scission, restauration).
 * À appeler dans une transaction.
 */
export function writeContent(
  db: DatabaseSync,
  id: number,
  contentJson: string,
  now: Date,
  log: boolean
): ContentWrite {
  const text = docToPlainText(contentJson)
  const words = countWords(text)
  const chars = countChars(text)
  const old = db
    .prepare('SELECT content_json, word_count, char_count FROM node WHERE id = ?')
    .get(id) as { content_json: string; word_count: number; char_count: number } | undefined
  if (!old) throw new AppError('node-not-found')
  if (old.content_json === contentJson)
    return { wordCount: words, charCount: chars, changed: false }

  db.prepare(
    `UPDATE node SET content_json = ?, content_text = ?, word_count = ?, char_count = ?,
       updated_at = ? WHERE id = ?`
  ).run(contentJson, text, words, chars, now.toISOString(), id)
  // Les liens avec les fiches du Monde suivent le texte, dans la même transaction. Ce sont des
  // données dérivées : leur calcul ne doit JAMAIS faire échouer l'enregistrement du texte.
  try {
    refreshNodeMentions(db, id, contentJson, text)
  } catch (error) {
    console.error('[imagina] liens du Monde non mis à jour', error)
  }

  if (log) {
    const dw = words - old.word_count
    const dc = chars - old.char_count
    db.prepare(
      `INSERT INTO writing_log (day, words_added, words_removed, chars_added, chars_removed, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(day) DO UPDATE SET
         words_added = words_added + excluded.words_added,
         words_removed = words_removed + excluded.words_removed,
         chars_added = chars_added + excluded.chars_added,
         chars_removed = chars_removed + excluded.chars_removed,
         updated_at = excluded.updated_at`
    ).run(
      localDay(now),
      Math.max(dw, 0),
      Math.max(-dw, 0),
      Math.max(dc, 0),
      Math.max(-dc, 0),
      now.toISOString()
    )
    // Séance d'écriture : donnée dérivée, qui ne doit JAMAIS faire échouer l'enregistrement.
    try {
      recordSession(db, now, localDay(now), dw, dc)
    } catch (error) {
      console.error('[imagina] séance d’écriture non mise à jour', error)
    }
  }
  return { wordCount: words, charCount: chars, changed: true }
}
