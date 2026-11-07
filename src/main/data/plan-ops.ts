import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import { isEmptyDocJson, mergeDocJson, normalizeDocJson } from '@shared/doc-ops'
import { canMove, childrenOf, descendantsOf, insertAt } from '@shared/outline-ops'
import {
  canBeChildOf,
  type ManuscriptItem,
  type NodeKind,
  type NodeMetaPatch
} from '@shared/project'
import { isDocJson } from '@shared/prosemirror-text'
import { parseNodeTitle } from '@shared/validation'
import {
  activeChildIds,
  getRow,
  getTagIds,
  renumber,
  treeNodes,
  writeContent,
  type Row
} from './node-store'
import { createSnapshot } from './snapshots'
import { setNodeTags } from './labels'

/**
 * Opérations qui modifient la structure du plan. Toutes s'exécutent dans la transaction de
 * l'appelant (`ProjectSession`) : une opération est complète ou absente.
 */

export function createNode(
  db: DatabaseSync,
  now: Date,
  input: { kind: NodeKind; parentId: number | null; title: string; index?: number }
): number {
  let parentKind: NodeKind | null = null
  if (input.parentId !== null) {
    const parent = getRow(db, input.parentId)
    if (parent.trashed_at !== null) throw new AppError('invalid-hierarchy')
    parentKind = parent.kind
  }
  if (!canBeChildOf(input.kind, parentKind)) throw new AppError('invalid-hierarchy')

  const title = parseNodeTitle(input.title)
  const last = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS p FROM node WHERE parent_id IS ?')
    .get(input.parentId) as { p: number }
  const stamp = now.toISOString()
  const res = db
    .prepare(
      `INSERT INTO node (parent_id, kind, position, title, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(input.parentId, input.kind, last.p + 1, title, stamp, stamp)
  const id = Number(res.lastInsertRowid)
  if (input.index !== undefined) {
    renumber(db, input.parentId, insertAt(activeChildIds(db, input.parentId), id, input.index))
  }
  return id
}

export function updateMeta(db: DatabaseSync, now: Date, id: number, patch: NodeMetaPatch): void {
  getRow(db, id)
  if (patch.statusId !== undefined && patch.statusId !== null) {
    if (!db.prepare('SELECT 1 AS x FROM status WHERE id = ?').get(patch.statusId)) {
      throw new AppError('status-not-found')
    }
  }
  const columns: Record<string, string | number | null> = {}
  if (patch.synopsis !== undefined) columns['synopsis'] = patch.synopsis
  if (patch.notes !== undefined) columns['notes'] = patch.notes
  if (patch.pov !== undefined) columns['pov'] = patch.pov
  if (patch.location !== undefined) columns['location'] = patch.location
  if (patch.storyDate !== undefined) columns['story_date'] = patch.storyDate
  if (patch.statusId !== undefined) columns['status_id'] = patch.statusId
  const names = Object.keys(columns)
  if (names.length === 0) return
  // Les noms de colonnes viennent de la liste fermée ci-dessus, jamais de l'entrée.
  db.prepare(
    `UPDATE node SET ${names.map((n) => `${n} = ?`).join(', ')}, updated_at = ? WHERE id = ?`
  ).run(...names.map((n) => columns[n] ?? null), now.toISOString(), id)
}

/** Déplace un élément (et ses descendants) vers `parentId`, au rang final `index`. */
export function moveNode(
  db: DatabaseSync,
  id: number,
  parentId: number | null,
  index: number
): void {
  const nodes = treeNodes(db)
  const node = nodes.find((n) => n.id === id)
  if (!node) throw new AppError('node-not-found')
  if (!canMove(nodes, id, parentId)) throw new AppError('invalid-hierarchy')

  const oldParent = node.parentId
  if (oldParent !== parentId) {
    db.prepare('UPDATE node SET parent_id = ? WHERE id = ?').run(parentId, id)
  }
  renumber(db, parentId, insertAt(activeChildIds(db, parentId), id, index))
  if (oldParent !== parentId) renumber(db, oldParent, activeChildIds(db, oldParent))
}

/** Copie un élément avec ses descendants (hors corbeille), juste après l'original. */
export function duplicateNode(db: DatabaseSync, now: Date, id: number, title: string): number {
  const nodes = treeNodes(db)
  const original = nodes.find((n) => n.id === id)
  if (!original) throw new AppError('node-not-found')
  if (original.trashed) throw new AppError('invalid-hierarchy')

  const stamp = now.toISOString()
  const insert = db.prepare(
    `INSERT INTO node (parent_id, kind, position, title, synopsis, notes, status_id, content_json,
       content_text, word_count, char_count, word_goal, pov, location, story_date, created_at, updated_at)
     SELECT ?, kind, position, ?, synopsis, notes, status_id, content_json,
       content_text, word_count, char_count, word_goal, pov, location, story_date, ?, ?
     FROM node WHERE id = ?`
  )
  const copyTags = db.prepare(
    'INSERT INTO node_tag (node_id, tag_id) SELECT ?, tag_id FROM node_tag WHERE node_id = ?'
  )

  const copy = (sourceId: number, parentId: number | null, newTitle: string | null): number => {
    const source = getRow(db, sourceId)
    const res = insert.run(parentId, newTitle ?? source.title, stamp, stamp, sourceId)
    const copyId = Number(res.lastInsertRowid)
    copyTags.run(copyId, sourceId)
    for (const child of childrenOf(nodes, sourceId)) copy(child.id, copyId, null)
    return copyId
  }

  const original_title = getRow(db, id).title
  const rootCopy = copy(id, original.parentId, title.trim() === '' ? original_title : title)
  const siblings = activeChildIds(db, original.parentId).filter((x) => x !== rootCopy)
  const at = siblings.indexOf(id)
  renumber(db, original.parentId, insertAt(siblings, rootCopy, at + 1))
  return rootCopy
}

/** Met un élément et tous ses descendants à la corbeille (même horodatage : restauration groupée). */
export function trashNode(db: DatabaseSync, now: Date, id: number): void {
  const nodes = treeNodes(db)
  const node = nodes.find((n) => n.id === id)
  if (!node) throw new AppError('node-not-found')
  if (node.trashed) return
  const stamp = now.toISOString()
  const ids = [
    id,
    ...descendantsOf(nodes, id)
      .filter((n) => !n.trashed)
      .map((n) => n.id)
  ]
  const update = db.prepare('UPDATE node SET trashed_at = ? WHERE id = ?')
  for (const x of ids) update.run(stamp, x)
  // Les rangs des frères ne changent pas : l'élément retrouvera sa place à la restauration.
}

/**
 * Sort un élément de la corbeille avec les descendants qui y ont été mis en même temps. Il
 * retrouve son parent s'il existe encore et peut l'accueillir ; sinon il revient à la racine.
 */
export function restoreNode(db: DatabaseSync, id: number): void {
  const nodes = treeNodes(db)
  const node = nodes.find((n) => n.id === id)
  if (!node) throw new AppError('node-not-found')
  if (!node.trashed) return
  const stamp = getRow(db, id).trashed_at as string

  const group = [id, ...descendantsOf(nodes, id).map((n) => n.id)].filter(
    (x) => getRow(db, x).trashed_at === stamp
  )
  const restore = db.prepare('UPDATE node SET trashed_at = NULL WHERE id = ?')
  for (const x of group) restore.run(x)

  const parent = node.parentId === null ? undefined : nodes.find((n) => n.id === node.parentId)
  const parentOk =
    node.parentId === null ||
    (parent !== undefined && !parent.trashed && canBeChildOf(node.kind, parent.kind))
  if (!parentOk) {
    const last = db
      .prepare('SELECT COALESCE(MAX(position), -1) AS p FROM node WHERE parent_id IS NULL')
      .get() as { p: number }
    db.prepare('UPDATE node SET parent_id = NULL, position = ? WHERE id = ?').run(last.p + 1, id)
  }
  const finalParent = parentOk ? node.parentId : null
  renumber(db, finalParent, activeChildIds(db, finalParent))
}

/** Supprime définitivement un élément de la corbeille (et ses descendants, étiquettes, instantanés). */
export function purgeNode(db: DatabaseSync, id: number): void {
  const row = getRow(db, id)
  if (row.trashed_at === null) throw new AppError('invalid-hierarchy')
  db.prepare('DELETE FROM node WHERE id = ?').run(id)
}

export function emptyTrash(db: DatabaseSync): void {
  db.prepare('DELETE FROM node WHERE trashed_at IS NOT NULL').run()
}

function joinText(a: string, b: string): string {
  if (a.trim() === '') return b
  if (b.trim() === '') return a
  return `${a}\n\n${b}`
}

/**
 * Fusionne un élément avec le suivant du même type. Scènes : les textes sont assemblés (séparateur
 * de scène entre les deux) après un instantané de chacune. Chapitres/parties : les enfants du
 * suivant passent à la fin. Le suivant est mis à la corbeille (récupérable). Retourne l'élément conservé.
 */
export function mergeWithNext(db: DatabaseSync, now: Date, id: number): number {
  const nodes = treeNodes(db)
  const node = nodes.find((n) => n.id === id)
  if (!node || node.trashed) throw new AppError('node-not-found')
  const siblings = childrenOf(nodes, node.parentId)
  const next = siblings[siblings.findIndex((n) => n.id === id) + 1]
  if (!next || next.kind !== node.kind) throw new AppError('nothing-to-merge')

  const a = db.prepare('SELECT synopsis, notes, content_json FROM node WHERE id = ?').get(id) as Row
  const b = db
    .prepare('SELECT synopsis, notes, content_json FROM node WHERE id = ?')
    .get(next.id) as Row

  if (node.kind === 'scene') {
    createSnapshot(db, id, '', 'before-merge', now)
    createSnapshot(db, next.id, '', 'before-merge', now)
    writeContent(
      db,
      id,
      mergeDocJson(a['content_json'] as string, b['content_json'] as string),
      now,
      false
    )
  } else {
    const own = activeChildIds(db, id)
    const moved = childrenOf(nodes, next.id).map((c) => c.id)
    for (const childId of moved) {
      db.prepare('UPDATE node SET parent_id = ? WHERE id = ?').run(id, childId)
    }
    renumber(db, id, [...own, ...moved])
  }

  updateMeta(db, now, id, {
    synopsis: joinText(a['synopsis'] as string, b['synopsis'] as string),
    notes: joinText(a['notes'] as string, b['notes'] as string)
  })
  const tags = [...new Set([...getTagIds(db, id), ...getTagIds(db, next.id)])]
  setNodeTags(db, id, tags)
  trashNode(db, now, next.id)
  return id
}

/**
 * Scinde une scène en deux : `beforeJson` reste dans la scène, `afterJson` forme une nouvelle
 * scène juste après (même statut, point de vue, lieu, date, étiquettes). Instantané préalable.
 */
export function splitScene(
  db: DatabaseSync,
  now: Date,
  input: { id: number; beforeJson: string; afterJson: string; title: string }
): number {
  const row = getRow(db, input.id)
  if (row.kind !== 'scene' || row.trashed_at !== null) throw new AppError('invalid-hierarchy')
  if (!isDocJson(input.beforeJson) || !isDocJson(input.afterJson))
    throw new AppError('invalid-input')
  const before = normalizeDocJson(input.beforeJson)
  const after = normalizeDocJson(input.afterJson)

  createSnapshot(db, input.id, '', 'before-split', now)
  writeContent(db, input.id, before, now, false)

  const created = createNode(db, now, {
    kind: 'scene',
    parentId: row.parent_id,
    title: input.title === '' ? row.title : input.title,
    index: activeChildIds(db, row.parent_id).indexOf(input.id) + 1
  })
  db.prepare(
    'UPDATE node SET status_id = ?, pov = ?, location = ?, story_date = ? WHERE id = ?'
  ).run(row.status_id, row.pov, row.location, row.story_date, created)
  setNodeTags(db, created, getTagIds(db, input.id))
  writeContent(db, created, after, now, false)
  return created
}

/** Manuscrit en ordre de lecture (éléments hors corbeille), avec le texte des scènes. */
export function manuscript(db: DatabaseSync): ManuscriptItem[] {
  const rows = db
    .prepare(
      'SELECT id, parent_id, kind, position, title, content_json FROM node WHERE trashed_at IS NULL'
    )
    .all() as unknown as {
    id: number
    parent_id: number | null
    kind: NodeKind
    position: number
    title: string
    content_json: string
  }[]
  const tree = rows.map((r) => ({
    id: r.id,
    parentId: r.parent_id,
    kind: r.kind,
    position: r.position,
    trashed: false
  }))
  const byId = new Map(rows.map((r) => [r.id, r]))
  const result: ManuscriptItem[] = []
  const visit = (parentId: number | null, depth: number): void => {
    for (const child of childrenOf(tree, parentId)) {
      const r = byId.get(child.id)
      if (!r) continue
      result.push({
        id: r.id,
        kind: r.kind,
        depth,
        title: r.title,
        contentJson: r.kind === 'scene' && !isEmptyDocJson(r.content_json) ? r.content_json : ''
      })
      visit(r.id, depth + 1)
    }
  }
  visit(null, 0)
  return result
}
