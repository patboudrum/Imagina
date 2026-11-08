import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import {
  RESEARCH_LIMITS,
  type ResearchDetail,
  type ResearchFolder,
  type ResearchItemSummary,
  type ResearchKind,
  type ResearchLink,
  type ResearchLinkKind,
  type ResearchPatch
} from '@shared/research'

/** Documents de recherche : dossiers, éléments, étiquettes, liens (SQL uniquement, sans fichiers). */

type Row = Record<string, string | number | bigint | Uint8Array | null>

// ───────────────────────── Lecture ─────────────────────────

export function listFolders(db: DatabaseSync): ResearchFolder[] {
  const rows = db
    .prepare('SELECT id, name, position FROM research_folder ORDER BY position, id')
    .all() as unknown as ResearchFolder[]
  return rows.map((r) => ({ id: r.id, name: r.name, position: r.position }))
}

const SUMMARY_SQL = `
  SELECT i.id, i.kind, i.folder_id, i.title, i.url, i.source, i.caption,
         substr(i.body, 1, ${RESEARCH_LIMITS.excerptChars}) AS excerpt,
         COALESCE(a.name, '') AS file_name, COALESCE(a.size, 0) AS file_size,
         i.trashed_at, i.created_at, i.updated_at
    FROM research_item i
    LEFT JOIN asset a ON a.id = i.asset_id`

function toSummary(r: Row, tagIds: number[]): ResearchItemSummary {
  return {
    id: r['id'] as number,
    kind: r['kind'] as ResearchKind,
    folderId: (r['folder_id'] as number | null) ?? null,
    title: r['title'] as string,
    url: r['url'] as string,
    source: r['source'] as string,
    caption: r['caption'] as string,
    excerpt: r['excerpt'] as string,
    fileName: r['file_name'] as string,
    fileSize: r['file_size'] as number,
    tagIds,
    trashed: r['trashed_at'] !== null,
    createdAt: r['created_at'] as string,
    updatedAt: r['updated_at'] as string
  }
}

function tagsByItem(db: DatabaseSync): Map<number, number[]> {
  const rows = db
    .prepare('SELECT item_id, tag_id FROM research_item_tag ORDER BY item_id, tag_id')
    .all() as unknown as Array<{ item_id: number; tag_id: number }>
  const map = new Map<number, number[]>()
  for (const { item_id, tag_id } of rows) {
    const list = map.get(item_id)
    if (list) list.push(tag_id)
    else map.set(item_id, [tag_id])
  }
  return map
}

export function listItems(db: DatabaseSync): ResearchItemSummary[] {
  const tags = tagsByItem(db)
  const rows = db.prepare(`${SUMMARY_SQL} ORDER BY i.id`).all() as unknown as Row[]
  return rows.map((r) => toSummary(r, tags.get(r['id'] as number) ?? []))
}

export function getItemSummary(db: DatabaseSync, id: number): ResearchItemSummary {
  const row = db.prepare(`${SUMMARY_SQL} WHERE i.id = ?`).get(id) as Row | undefined
  if (!row) throw new AppError('research-not-found')
  const tags = db
    .prepare('SELECT tag_id FROM research_item_tag WHERE item_id = ? ORDER BY tag_id')
    .all(id) as unknown as Array<{ tag_id: number }>
  return toSummary(
    row,
    tags.map((t) => t.tag_id)
  )
}

export function listLinks(db: DatabaseSync): ResearchLink[] {
  const rows = db
    .prepare(
      'SELECT item_id, node_id, entity_id FROM research_link ORDER BY item_id, node_id IS NULL, node_id, entity_id'
    )
    .all() as unknown as Array<{
    item_id: number
    node_id: number | null
    entity_id: number | null
  }>
  return rows.map((r) =>
    r.node_id !== null
      ? { itemId: r.item_id, kind: 'node', targetId: r.node_id }
      : { itemId: r.item_id, kind: 'entity', targetId: r.entity_id as number }
  )
}

export function getSnapshot(db: DatabaseSync): {
  folders: ResearchFolder[]
  items: ResearchItemSummary[]
  links: ResearchLink[]
} {
  return { folders: listFolders(db), items: listItems(db), links: listLinks(db) }
}

export function getItemDetail(db: DatabaseSync, id: number): ResearchDetail {
  const row = db.prepare('SELECT id, body FROM research_item WHERE id = ?').get(id) as
    { id: number; body: string } | undefined
  if (!row) throw new AppError('research-not-found')
  return { id: row.id, body: row.body }
}

export interface ItemFile {
  kind: ResearchKind
  path: string
  name: string
  mime: string
}

/** Fichier d'un document (null pour une note, une adresse ou une citation). */
export function getItemFile(db: DatabaseSync, id: number): ItemFile | null {
  const row = db
    .prepare(
      `SELECT i.kind, a.path, a.name, a.mime FROM research_item i
         LEFT JOIN asset a ON a.id = i.asset_id WHERE i.id = ?`
    )
    .get(id) as
    | { kind: ResearchKind; path: string | null; name: string | null; mime: string | null }
    | undefined
  if (!row) throw new AppError('research-not-found')
  if (row.path === null) return null
  return { kind: row.kind, path: row.path, name: row.name ?? '', mime: row.mime ?? '' }
}

// ───────────────────────── Dossiers ─────────────────────────

function assertFolder(db: DatabaseSync, id: number): void {
  if (!db.prepare('SELECT 1 AS x FROM research_folder WHERE id = ?').get(id)) {
    throw new AppError('folder-not-found')
  }
}

function assertFolderNameFree(db: DatabaseSync, name: string, exceptId: number | null): void {
  const clash = db.prepare('SELECT id FROM research_folder WHERE name = ?').get(name) as
    { id: number } | undefined
  if (clash && clash.id !== exceptId) throw new AppError('label-exists')
}

export function createFolder(db: DatabaseSync, name: string): number {
  const count = db.prepare('SELECT COUNT(*) AS n FROM research_folder').get() as { n: number }
  if (count.n >= RESEARCH_LIMITS.maxFolders) throw new AppError('limit-reached')
  assertFolderNameFree(db, name, null)
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM research_folder').get() as {
    p: number
  }
  const result = db
    .prepare('INSERT INTO research_folder (name, position) VALUES (?, ?)')
    .run(name, last.p + 1)
  return Number(result.lastInsertRowid)
}

export function renameFolder(db: DatabaseSync, id: number, name: string): void {
  assertFolder(db, id)
  assertFolderNameFree(db, name, id)
  db.prepare('UPDATE research_folder SET name = ? WHERE id = ?').run(name, id)
}

/** Supprime un dossier : ses documents ne sont pas touchés (ils sortent du dossier). */
export function deleteFolder(db: DatabaseSync, id: number): void {
  assertFolder(db, id)
  db.prepare('DELETE FROM research_folder WHERE id = ?').run(id)
}

// ───────────────────────── Éléments ─────────────────────────

function assertCapacity(db: DatabaseSync): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM research_item').get() as { n: number }
  if (count.n >= RESEARCH_LIMITS.maxItems) throw new AppError('limit-reached')
}

export function createWrittenItem(
  db: DatabaseSync,
  now: Date,
  input: { kind: 'note' | 'url' | 'quote'; title: string; folderId: number | null; url?: string }
): number {
  assertCapacity(db)
  if (input.folderId !== null) assertFolder(db, input.folderId)
  const stamp = now.toISOString()
  const result = db
    .prepare(
      `INSERT INTO research_item (kind, folder_id, title, url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(input.kind, input.folderId, input.title, input.url ?? '', stamp, stamp)
  return Number(result.lastInsertRowid)
}

export function createFileItem(
  db: DatabaseSync,
  now: Date,
  input: {
    kind: ResearchKind
    title: string
    folderId: number | null
    file: { path: string; name: string; mime: string; size: number; sha256: string }
  }
): number {
  assertCapacity(db)
  if (input.folderId !== null) assertFolder(db, input.folderId)
  const stamp = now.toISOString()
  const asset = db
    .prepare(
      `INSERT INTO asset (path, name, mime, size, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.file.path,
      input.file.name,
      input.file.mime,
      input.file.size,
      input.file.sha256,
      stamp
    )
  const result = db
    .prepare(
      `INSERT INTO research_item (kind, folder_id, title, asset_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(input.kind, input.folderId, input.title, Number(asset.lastInsertRowid), stamp, stamp)
  return Number(result.lastInsertRowid)
}

/** Seuls les champs fournis changent ; `updated_at` n'avance que si une valeur change vraiment. */
export function updateItem(db: DatabaseSync, now: Date, id: number, patch: ResearchPatch): void {
  const current = db.prepare('SELECT * FROM research_item WHERE id = ?').get(id) as Row | undefined
  if (!current) throw new AppError('research-not-found')
  const columns: Array<[string, string | number | null]> = []
  const maybe = (column: string, value: string | undefined): void => {
    if (value !== undefined && value !== current[column]) columns.push([column, value])
  }
  maybe('title', patch.title)
  maybe('body', patch.body)
  maybe('url', patch.url)
  maybe('source', patch.source)
  maybe('caption', patch.caption)
  if (patch.folderId !== undefined && patch.folderId !== current['folder_id']) {
    if (patch.folderId !== null) assertFolder(db, patch.folderId)
    columns.push(['folder_id', patch.folderId])
  }
  if (columns.length === 0) return
  const assignments = columns.map(([column]) => `${column} = ?`).join(', ')
  db.prepare(`UPDATE research_item SET ${assignments}, updated_at = ? WHERE id = ?`).run(
    ...columns.map(([, value]) => value),
    now.toISOString(),
    id
  )
}

export function setItemTags(db: DatabaseSync, id: number, tagIds: readonly number[]): void {
  getItemSummary(db, id)
  for (const tagId of tagIds) {
    if (!db.prepare('SELECT 1 AS x FROM tag WHERE id = ?').get(tagId)) {
      throw new AppError('tag-not-found')
    }
  }
  db.prepare('DELETE FROM research_item_tag WHERE item_id = ?').run(id)
  const insert = db.prepare('INSERT INTO research_item_tag (item_id, tag_id) VALUES (?, ?)')
  for (const tagId of tagIds) insert.run(id, tagId)
}

export function trashItem(db: DatabaseSync, now: Date, id: number): void {
  const item = getItemSummary(db, id)
  if (item.trashed) return
  db.prepare('UPDATE research_item SET trashed_at = ? WHERE id = ?').run(now.toISOString(), id)
}

export function restoreItem(db: DatabaseSync, id: number): void {
  const item = getItemSummary(db, id)
  if (!item.trashed) return
  db.prepare('UPDATE research_item SET trashed_at = NULL WHERE id = ?').run(id)
}

export function trashedItemIds(db: DatabaseSync): number[] {
  const rows = db
    .prepare('SELECT id FROM research_item WHERE trashed_at IS NOT NULL')
    .all() as unknown as Array<{ id: number }>
  return rows.map((r) => r.id)
}

/**
 * Suppression définitive d'un document de la corbeille. Retourne le chemin de son fichier
 * (à mettre de côté une fois la transaction validée), ou null.
 */
export function purgeItem(db: DatabaseSync, id: number): string | null {
  const item = getItemSummary(db, id)
  if (!item.trashed) throw new AppError('invalid-input')
  const row = db
    .prepare(
      `SELECT a.id AS asset_id, a.path FROM research_item i
         LEFT JOIN asset a ON a.id = i.asset_id WHERE i.id = ?`
    )
    .get(id) as { asset_id: number | null; path: string | null }
  db.prepare('DELETE FROM research_item WHERE id = ?').run(id)
  if (row.asset_id !== null) db.prepare('DELETE FROM asset WHERE id = ?').run(row.asset_id)
  return row.path
}

// ───────────────────────── Liens ─────────────────────────

export function addLink(
  db: DatabaseSync,
  itemId: number,
  kind: ResearchLinkKind,
  targetId: number
): void {
  getItemSummary(db, itemId)
  if (kind === 'node') {
    if (!db.prepare('SELECT 1 AS x FROM node WHERE id = ?').get(targetId)) {
      throw new AppError('node-not-found')
    }
  } else if (!db.prepare('SELECT 1 AS x FROM entity WHERE id = ?').get(targetId)) {
    throw new AppError('entity-not-found')
  }
  const count = db
    .prepare('SELECT COUNT(*) AS n FROM research_link WHERE item_id = ?')
    .get(itemId) as { n: number }
  if (count.n >= RESEARCH_LIMITS.maxLinksPerItem) throw new AppError('limit-reached')
  if (kind === 'node') {
    db.prepare('INSERT OR IGNORE INTO research_link (item_id, node_id) VALUES (?, ?)').run(
      itemId,
      targetId
    )
  } else {
    db.prepare('INSERT OR IGNORE INTO research_link (item_id, entity_id) VALUES (?, ?)').run(
      itemId,
      targetId
    )
  }
}

export function removeLink(
  db: DatabaseSync,
  itemId: number,
  kind: ResearchLinkKind,
  targetId: number
): void {
  const column = kind === 'node' ? 'node_id' : 'entity_id'
  db.prepare(`DELETE FROM research_link WHERE item_id = ? AND ${column} = ?`).run(itemId, targetId)
}
