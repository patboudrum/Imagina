import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import { canBeChildOf, type NodeKind } from '@shared/project'
import { getRow, writeContent } from './node-store'

/** Insertion d'un plan importé (parties, chapitres, scènes). Tout est ajouté ; rien n'est modifié. */

export interface ImportedNode {
  kind: NodeKind
  title: string
  /** Document de l'éditeur (scènes seulement). */
  contentJson?: string
  children: ImportedNode[]
}

/** Taille maximale du document d'une scène (même borne que l'enregistrement dans l'éditeur). */
export const MAX_SCENE_BYTES = 20 * 1024 * 1024

/**
 * Ajoute les éléments à la fin de `parentId` (null = fin du manuscrit). À appeler dans une
 * transaction. Retourne l'identifiant du premier élément créé.
 */
export function insertImported(
  db: DatabaseSync,
  now: Date,
  roots: readonly ImportedNode[],
  parentId: number | null
): number | null {
  let parentKind: NodeKind | null = null
  if (parentId !== null) {
    const parent = getRow(db, parentId)
    if (parent.trashed_at !== null) throw new AppError('invalid-hierarchy')
    parentKind = parent.kind
  }
  const stamp = now.toISOString()
  const insert = db.prepare(
    `INSERT INTO node (parent_id, kind, position, title, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
  let first: number | null = null

  const add = (
    node: ImportedNode,
    parent: number | null,
    parentOf: NodeKind | null,
    position: number
  ): void => {
    if (!canBeChildOf(node.kind, parentOf)) throw new AppError('invalid-hierarchy')
    const id = Number(
      insert.run(parent, node.kind, position, node.title, stamp, stamp).lastInsertRowid
    )
    first ??= id
    if (node.kind === 'scene' && node.contentJson !== undefined) {
      if (node.contentJson.length > MAX_SCENE_BYTES) throw new AppError('import-too-large')
      // Importer n'est pas écrire : ni journal d'écriture ni séance (comme la fusion ou la scission).
      writeContent(db, id, node.contentJson, now, false)
    }
    node.children.forEach((child, index) => add(child, id, node.kind, index))
  }

  const last = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS p FROM node WHERE parent_id IS ?')
    .get(parentId) as { p: number }
  roots.forEach((root, index) => add(root, parentId, parentKind, last.p + 1 + index))
  return first
}
