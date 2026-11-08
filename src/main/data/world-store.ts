import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import {
  MAX_DICTIONARY_WORD_LENGTH,
  MAX_DICTIONARY_WORDS,
  dictionaryTokens,
  normalizeDictionaryWord
} from '@shared/grammar'
import { countMentionLinks } from '@shared/prosemirror-text'
import {
  WORLD_LIMITS,
  buildDetector,
  cleanName,
  countMatches,
  detectionTerms,
  fieldKeys,
  isCategoryKind,
  type CategoryKind,
  type CategoryPatch,
  type CustomField,
  type EntityDetail,
  type EntityPatch,
  type EntityRelation,
  type EntitySummary,
  type Occurrence,
  type Question,
  type SceneEntity,
  type TimelineEvent,
  type WorldCategory,
  type WorldSnapshot
} from '@shared/world'

/**
 * Monde : catégories, fiches, relations, et liens entre fiches et scènes (table `mention`,
 * données dérivées du texte). Aucune dépendance à Electron. Les fonctions sont appelées dans
 * les transactions de `ProjectSession`.
 */

type Row = Record<string, string | number | bigint | Uint8Array | null>

// ───────────────────────── Lecture tolérante des colonnes JSON ─────────────────────────

function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function toStringList(raw: unknown): string[] {
  const value = parseJson(raw)
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function toStringMap(raw: unknown): Record<string, string> {
  const value = parseJson(raw)
  const out: Record<string, string> = {}
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) if (typeof v === 'string') out[k] = v
  }
  return out
}

function toCustom(raw: unknown): CustomField[] {
  const value = parseJson(raw)
  if (!Array.isArray(value)) return []
  return value
    .filter((v): v is CustomField => typeof v?.label === 'string' && typeof v?.value === 'string')
    .map((v) => ({ label: v.label, value: v.value }))
}

function toTimeline(raw: unknown): TimelineEvent[] {
  const value = parseJson(raw)
  if (!Array.isArray(value)) return []
  return value
    .filter((v): v is TimelineEvent => typeof v?.when === 'string' && typeof v?.what === 'string')
    .map((v) => ({ when: v.when, what: v.what }))
}

function toQuestions(raw: unknown): Question[] {
  const value = parseJson(raw)
  if (!Array.isArray(value)) return []
  return value
    .filter((v): v is Question => typeof v?.id === 'string' && typeof v?.label === 'string')
    .map((v) => ({ id: v.id, label: v.label }))
}

// ───────────────────────── Catégories ─────────────────────────

function toCategory(r: Row): WorldCategory {
  return {
    id: r['id'] as number,
    kind: r['kind'] as CategoryKind,
    name: r['name'] as string,
    singular: r['singular'] as string,
    color: r['color'] as string,
    position: r['position'] as number,
    questions: toQuestions(r['questions'])
  }
}

export function listCategories(db: DatabaseSync): WorldCategory[] {
  const rows = db
    .prepare('SELECT * FROM entity_category ORDER BY position, id')
    .all() as unknown as Row[]
  return rows.map(toCategory)
}

function getCategory(db: DatabaseSync, id: number): WorldCategory {
  const row = db.prepare('SELECT * FROM entity_category WHERE id = ?').get(id) as Row | undefined
  if (!row) throw new AppError('category-not-found')
  return toCategory(row)
}

function assertCategoryNameFree(db: DatabaseSync, name: string, exceptId: number | null): void {
  const clash = db.prepare('SELECT id FROM entity_category WHERE name = ?').get(name) as
    { id: number } | undefined
  if (clash && clash.id !== exceptId) throw new AppError('label-exists')
}

export function createCategory(
  db: DatabaseSync,
  name: string,
  singular: string,
  color: string
): number {
  const count = db.prepare('SELECT COUNT(*) AS n FROM entity_category').get() as { n: number }
  if (count.n >= WORLD_LIMITS.maxCategories) throw new AppError('limit-reached')
  assertCategoryNameFree(db, name, null)
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM entity_category').get() as {
    p: number
  }
  const result = db
    .prepare(
      `INSERT INTO entity_category (kind, name, singular, color, position, questions)
       VALUES ('custom', ?, ?, ?, ?, '[]')`
    )
    .run(name, singular, color, last.p + 1)
  return Number(result.lastInsertRowid)
}

/** Identifiants des questions retirées par un nouveau questionnaire. */
export function removedQuestionIds(
  db: DatabaseSync,
  categoryId: number,
  questions: readonly Question[]
): string[] {
  const kept = new Set(questions.map((q) => q.id))
  return getCategory(db, categoryId)
    .questions.map((q) => q.id)
    .filter((id) => !kept.has(id))
}

/** Nombre de réponses (non vides) saisies pour ces questions dans la catégorie. */
export function countAnswers(db: DatabaseSync, categoryId: number, ids: readonly string[]): number {
  if (ids.length === 0) return 0
  const rows = db
    .prepare('SELECT answers FROM entity WHERE category_id = ?')
    .all(categoryId) as unknown as Array<{ answers: string }>
  let total = 0
  for (const row of rows) {
    const answers = toStringMap(row.answers)
    for (const id of ids) if ((answers[id] ?? '').length > 0) total++
  }
  return total
}

export function updateCategory(db: DatabaseSync, id: number, patch: CategoryPatch): void {
  const current = getCategory(db, id)
  if (patch.name !== undefined) {
    assertCategoryNameFree(db, patch.name, id)
    db.prepare('UPDATE entity_category SET name = ? WHERE id = ?').run(patch.name, id)
  }
  if (patch.singular !== undefined) {
    db.prepare('UPDATE entity_category SET singular = ? WHERE id = ?').run(patch.singular, id)
  }
  if (patch.color !== undefined) {
    db.prepare('UPDATE entity_category SET color = ? WHERE id = ?').run(patch.color, id)
  }
  if (patch.questions !== undefined) {
    const ids = new Set<string>()
    for (const q of patch.questions) {
      if (ids.has(q.id)) throw new AppError('invalid-input')
      ids.add(q.id)
    }
    // Une question retirée emporte ses réponses : elles ne resteraient pas visibles.
    const removed = current.questions.map((q) => q.id).filter((qid) => !ids.has(qid))
    if (removed.length > 0) {
      const rows = db
        .prepare('SELECT id, answers FROM entity WHERE category_id = ?')
        .all(id) as unknown as Array<{ id: number; answers: string }>
      for (const row of rows) {
        const answers = toStringMap(row.answers)
        if (!removed.some((qid) => qid in answers)) continue
        for (const qid of removed) delete answers[qid]
        db.prepare('UPDATE entity SET answers = ? WHERE id = ?').run(
          JSON.stringify(answers),
          row.id
        )
      }
    }
    db.prepare('UPDATE entity_category SET questions = ? WHERE id = ?').run(
      JSON.stringify(patch.questions),
      id
    )
  }
}

/** Une catégorie de l'auteur se supprime seulement vide (corbeille comprise). */
export function deleteCategory(db: DatabaseSync, id: number): void {
  const category = getCategory(db, id)
  if (category.kind !== 'custom') throw new AppError('invalid-input')
  const used = db.prepare('SELECT COUNT(*) AS n FROM entity WHERE category_id = ?').get(id) as {
    n: number
  }
  if (used.n > 0) throw new AppError('category-not-empty')
  db.prepare('DELETE FROM entity_category WHERE id = ?').run(id)
}

// ───────────────────────── Fiches ─────────────────────────

const SUMMARY_SQL = `
  SELECT e.id, e.category_id, e.parent_id, e.name, e.aliases, e.summary, e.image, e.detect,
         e.trashed_at, e.updated_at,
         (SELECT COUNT(*) FROM mention m JOIN node n ON n.id = m.node_id
           WHERE m.entity_id = e.id AND n.trashed_at IS NULL) AS scenes
  FROM entity e`

function toSummary(r: Row): EntitySummary {
  return {
    id: r['id'] as number,
    categoryId: r['category_id'] as number,
    parentId: (r['parent_id'] as number | null) ?? null,
    name: r['name'] as string,
    aliases: toStringList(r['aliases']),
    summary: r['summary'] as string,
    hasImage: r['image'] !== null,
    detect: r['detect'] === 1,
    trashed: r['trashed_at'] !== null,
    scenes: r['scenes'] as number,
    updatedAt: r['updated_at'] as string
  }
}

export function listEntities(db: DatabaseSync): EntitySummary[] {
  const rows = db
    .prepare(`${SUMMARY_SQL} ORDER BY e.name COLLATE NOCASE, e.id`)
    .all() as unknown as Row[]
  return rows.map(toSummary)
}

export function getEntitySummary(db: DatabaseSync, id: number): EntitySummary {
  const row = db.prepare(`${SUMMARY_SQL} WHERE e.id = ?`).get(id) as Row | undefined
  if (!row) throw new AppError('entity-not-found')
  return toSummary(row)
}

export function getEntityDetail(db: DatabaseSync, id: number): EntityDetail {
  const summary = getEntitySummary(db, id)
  const row = db
    .prepare('SELECT fields, answers, custom, timeline, notes FROM entity WHERE id = ?')
    .get(id) as Row
  return {
    ...summary,
    fields: toStringMap(row['fields']),
    answers: toStringMap(row['answers']),
    custom: toCustom(row['custom']),
    timeline: toTimeline(row['timeline']),
    notes: row['notes'] as string
  }
}

/** Nom du fichier image d'une fiche (null s'il n'y en a pas). */
export function getEntityImage(db: DatabaseSync, id: number): string | null {
  const row = db.prepare('SELECT image FROM entity WHERE id = ?').get(id) as
    { image: string | null } | undefined
  if (!row) throw new AppError('entity-not-found')
  return row.image
}

export function setEntityImage(db: DatabaseSync, id: number, file: string | null, now: Date): void {
  getEntityImage(db, id)
  db.prepare('UPDATE entity SET image = ?, updated_at = ? WHERE id = ?').run(
    file,
    now.toISOString(),
    id
  )
}

function categoryKindOf(db: DatabaseSync, categoryId: number): CategoryKind {
  const row = db.prepare('SELECT kind FROM entity_category WHERE id = ?').get(categoryId) as
    { kind: string } | undefined
  if (!row || !isCategoryKind(row.kind)) throw new AppError('category-not-found')
  return row.kind
}

/** Nettoie une liste de surnoms : espaces, doublons, nom de la fiche retiré. */
export function cleanAliases(name: string, aliases: readonly string[]): string[] {
  const seen = new Set<string>([name])
  const out: string[] = []
  for (const raw of aliases) {
    const alias = cleanName(raw)
    if (alias.length === 0 || seen.has(alias)) continue
    if (alias.length > WORLD_LIMITS.alias) throw new AppError('invalid-input')
    seen.add(alias)
    out.push(alias)
  }
  if (out.length > WORLD_LIMITS.maxAliases) throw new AppError('invalid-input')
  return out
}

function assertParent(
  db: DatabaseSync,
  entityId: number | null,
  categoryId: number,
  parentId: number
): void {
  const parent = db
    .prepare('SELECT category_id, trashed_at FROM entity WHERE id = ?')
    .get(parentId) as { category_id: number; trashed_at: string | null } | undefined
  if (!parent) throw new AppError('entity-not-found')
  if (parent.category_id !== categoryId || parent.trashed_at !== null) {
    throw new AppError('invalid-hierarchy')
  }
  if (entityId === null) return
  // Pas de boucle : le parent ne peut pas être la fiche elle-même ni l'un de ses descendants.
  let cursor: number | null = parentId
  for (let depth = 0; cursor !== null && depth < 1000; depth++) {
    if (cursor === entityId) throw new AppError('invalid-hierarchy')
    const next = db.prepare('SELECT parent_id FROM entity WHERE id = ?').get(cursor) as
      { parent_id: number | null } | undefined
    cursor = next?.parent_id ?? null
  }
}

export function createEntity(
  db: DatabaseSync,
  now: Date,
  input: { categoryId: number; name: string; parentId: number | null }
): number {
  categoryKindOf(db, input.categoryId)
  const name = cleanName(input.name)
  if (name.length === 0 || name.length > WORLD_LIMITS.name) throw new AppError('invalid-input')
  const count = db.prepare('SELECT COUNT(*) AS n FROM entity').get() as { n: number }
  if (count.n >= WORLD_LIMITS.maxEntities) throw new AppError('limit-reached')
  if (input.parentId !== null) assertParent(db, null, input.categoryId, input.parentId)
  const stamp = now.toISOString()
  const result = db
    .prepare(
      `INSERT INTO entity (category_id, parent_id, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(input.categoryId, input.parentId, name, stamp, stamp)
  const id = Number(result.lastInsertRowid)
  rebuildEntityMentions(db, id)
  return id
}

/** Ce qu'une mise à jour a changé, pour savoir quoi recalculer / notifier. */
export interface EntityUpdate {
  summary: EntitySummary
  /** Nom, surnoms ou détection modifiés. */
  identityChanged: boolean
}

export function updateEntity(
  db: DatabaseSync,
  now: Date,
  id: number,
  patch: EntityPatch
): EntityUpdate {
  const current = getEntityDetail(db, id)
  const kind = categoryKindOf(db, current.categoryId)
  const sets: string[] = []
  const values: Array<string | number | null> = []
  const set = (column: string, value: string | number | null): void => {
    sets.push(`${column} = ?`)
    values.push(value)
  }

  const name = patch.name !== undefined ? cleanName(patch.name) : current.name
  if (patch.name !== undefined) {
    if (name.length === 0 || name.length > WORLD_LIMITS.name) throw new AppError('invalid-input')
    set('name', name)
  }
  // Un nouveau nom retire de la liste des surnoms un doublon éventuel.
  if (patch.aliases !== undefined || patch.name !== undefined) {
    set('aliases', JSON.stringify(cleanAliases(name, patch.aliases ?? current.aliases)))
  }
  if (patch.summary !== undefined) {
    if (patch.summary.length > WORLD_LIMITS.summary) throw new AppError('invalid-input')
    set('summary', patch.summary)
  }
  if (patch.detect !== undefined) set('detect', patch.detect ? 1 : 0)
  if (patch.parentId !== undefined) {
    if (patch.parentId !== null) assertParent(db, id, current.categoryId, patch.parentId)
    set('parent_id', patch.parentId)
  }
  if (patch.fields !== undefined) {
    const allowed = fieldKeys(kind)
    for (const [key, value] of Object.entries(patch.fields)) {
      if (!allowed.has(key) || value.length > WORLD_LIMITS.fieldText) {
        throw new AppError('invalid-input')
      }
    }
    set('fields', JSON.stringify({ ...current.fields, ...patch.fields }))
  }
  if (patch.answers !== undefined) {
    const questions = new Set(getCategory(db, current.categoryId).questions.map((q) => q.id))
    for (const [key, value] of Object.entries(patch.answers)) {
      if (!questions.has(key) || value.length > WORLD_LIMITS.answerText) {
        throw new AppError('invalid-input')
      }
    }
    set('answers', JSON.stringify({ ...current.answers, ...patch.answers }))
  }
  if (patch.custom !== undefined) set('custom', JSON.stringify(patch.custom))
  if (patch.timeline !== undefined) set('timeline', JSON.stringify(patch.timeline))
  if (patch.notes !== undefined) {
    if (patch.notes.length > WORLD_LIMITS.notes) throw new AppError('invalid-input')
    set('notes', patch.notes)
  }

  if (sets.length > 0) {
    set('updated_at', now.toISOString())
    db.prepare(`UPDATE entity SET ${sets.join(', ')} WHERE id = ?`).run(...values, id)
  }
  const identityChanged =
    patch.name !== undefined || patch.aliases !== undefined || patch.detect !== undefined
  if (identityChanged && current.trashed === false) rebuildEntityMentions(db, id)
  return { summary: getEntitySummary(db, id), identityChanged }
}

export function trashEntity(db: DatabaseSync, now: Date, id: number): void {
  const entity = getEntitySummary(db, id)
  if (entity.trashed) return
  db.prepare('UPDATE entity SET trashed_at = ?, updated_at = ? WHERE id = ?').run(
    now.toISOString(),
    now.toISOString(),
    id
  )
}

export function restoreEntity(db: DatabaseSync, id: number): void {
  const entity = getEntitySummary(db, id)
  if (!entity.trashed) return
  // Si le lieu englobant a disparu ou est à la corbeille, la fiche revient à la racine.
  if (entity.parentId !== null) {
    const parent = db.prepare('SELECT trashed_at FROM entity WHERE id = ?').get(entity.parentId) as
      { trashed_at: string | null } | undefined
    if (!parent || parent.trashed_at !== null) {
      db.prepare('UPDATE entity SET parent_id = NULL WHERE id = ?').run(id)
    }
  }
  db.prepare('UPDATE entity SET trashed_at = NULL WHERE id = ?').run(id)
  rebuildEntityMentions(db, id)
}

/** Suppression définitive d'une fiche de la corbeille ; retourne le fichier image à effacer. */
export function purgeEntity(db: DatabaseSync, id: number): string | null {
  const entity = getEntitySummary(db, id)
  if (!entity.trashed) throw new AppError('invalid-input')
  const image = getEntityImage(db, id)
  db.prepare('DELETE FROM entity WHERE id = ?').run(id)
  return image
}

/** Fichiers image de toutes les fiches de la corbeille (pour « vider la corbeille »). */
export function trashedEntityIds(db: DatabaseSync): number[] {
  const rows = db
    .prepare('SELECT id FROM entity WHERE trashed_at IS NOT NULL')
    .all() as unknown as Array<{ id: number }>
  return rows.map((r) => r.id)
}

export function getSnapshot(db: DatabaseSync): WorldSnapshot {
  return {
    categories: listCategories(db),
    entities: listEntities(db),
    relations: listRelations(db)
  }
}

// ───────────────────────── Relations ─────────────────────────

export function listRelations(db: DatabaseSync): EntityRelation[] {
  const rows = db
    .prepare('SELECT id, from_id, to_id, label FROM entity_relation ORDER BY id')
    .all() as unknown as Array<{ id: number; from_id: number; to_id: number; label: string }>
  return rows.map((r) => ({ id: r.id, fromId: r.from_id, toId: r.to_id, label: r.label }))
}

export function addRelation(db: DatabaseSync, fromId: number, toId: number, label: string): void {
  if (fromId === toId) throw new AppError('invalid-input')
  getEntitySummary(db, fromId)
  getEntitySummary(db, toId)
  const count = db.prepare('SELECT COUNT(*) AS n FROM entity_relation').get() as { n: number }
  if (count.n >= WORLD_LIMITS.maxRelations) throw new AppError('limit-reached')
  const clash = db
    .prepare('SELECT 1 AS x FROM entity_relation WHERE from_id = ? AND to_id = ? AND label = ?')
    .get(fromId, toId, label)
  if (clash) throw new AppError('already-exists')
  db.prepare('INSERT INTO entity_relation (from_id, to_id, label) VALUES (?, ?, ?)').run(
    fromId,
    toId,
    label
  )
}

export function updateRelation(db: DatabaseSync, id: number, label: string): void {
  const row = db.prepare('SELECT from_id, to_id FROM entity_relation WHERE id = ?').get(id) as
    { from_id: number; to_id: number } | undefined
  if (!row) throw new AppError('entity-not-found')
  const clash = db
    .prepare(
      'SELECT 1 AS x FROM entity_relation WHERE from_id = ? AND to_id = ? AND label = ? AND id <> ?'
    )
    .get(row.from_id, row.to_id, label, id)
  if (clash) throw new AppError('already-exists')
  db.prepare('UPDATE entity_relation SET label = ? WHERE id = ?').run(label, id)
}

export function removeRelation(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM entity_relation WHERE id = ?').run(id)
}

// ───────────────────────── Mentions (liens fiches ↔ scènes) ─────────────────────────

interface ActiveEntity {
  id: number
  terms: string[]
  detect: boolean
}

function activeEntities(db: DatabaseSync): ActiveEntity[] {
  const rows = db
    .prepare('SELECT id, name, aliases, detect FROM entity WHERE trashed_at IS NULL')
    .all() as unknown as Array<{ id: number; name: string; aliases: string; detect: number }>
  return rows.map((r) => ({
    id: r.id,
    terms: detectionTerms(r.name, toStringList(r.aliases)),
    detect: r.detect === 1
  }))
}

/**
 * Recalcule les liens d'UNE scène avec toutes les fiches actives (appelé à chaque
 * enregistrement du texte). La présence saisie à la main est conservée.
 */
export function refreshNodeMentions(
  db: DatabaseSync,
  nodeId: number,
  contentJson: string,
  contentText: string
): void {
  const entities = activeEntities(db)
  if (entities.length === 0) return
  const links = countMentionLinks(contentJson)
  const text = contentText.normalize('NFC')
  const manual = new Set(
    (
      db
        .prepare('SELECT entity_id FROM mention WHERE node_id = ? AND manual = 1')
        .all(nodeId) as unknown as Array<{ entity_id: number }>
    ).map((r) => r.entity_id)
  )
  const upsert = db.prepare(
    `INSERT INTO mention (node_id, entity_id, linked, found, manual) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(node_id, entity_id) DO UPDATE SET linked = excluded.linked, found = excluded.found`
  )
  const remove = db.prepare('DELETE FROM mention WHERE node_id = ? AND entity_id = ?')
  for (const entity of entities) {
    const linked = links.get(entity.id) ?? 0
    const found = entity.detect ? countMatches(buildDetector(entity.terms), text) : 0
    const isManual = manual.has(entity.id)
    if (linked > 0 || found > 0 || isManual) {
      upsert.run(nodeId, entity.id, linked, found, isManual ? 1 : 0)
    } else {
      remove.run(nodeId, entity.id)
    }
  }
}

/** Recalcule les liens d'une scène et de tous ses descendants (après une duplication). */
export function refreshSubtreeMentions(db: DatabaseSync, rootId: number): void {
  const rows = db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM node WHERE id = ?
         UNION ALL SELECT n.id FROM node n JOIN sub ON n.parent_id = sub.id
       )
       SELECT node.id, node.content_json, node.content_text FROM node JOIN sub ON node.id = sub.id`
    )
    .all(rootId) as unknown as Array<{ id: number; content_json: string; content_text: string }>
  for (const row of rows) refreshNodeMentions(db, row.id, row.content_json, row.content_text)
}

/**
 * Recalcule les liens d'UNE fiche avec toutes les scènes (création, nouveau nom ou surnom,
 * restauration). Les liens @ sont relus dans les documents.
 */
export function rebuildEntityMentions(db: DatabaseSync, entityId: number): void {
  const row = db
    .prepare('SELECT name, aliases, detect, trashed_at FROM entity WHERE id = ?')
    .get(entityId) as
    { name: string; aliases: string; detect: number; trashed_at: string | null } | undefined
  if (!row || row.trashed_at !== null) return

  const detector =
    row.detect === 1 ? buildDetector(detectionTerms(row.name, toStringList(row.aliases))) : null
  const found = new Map<number, { linked: number; found: number }>()
  const entry = (nodeId: number): { linked: number; found: number } => {
    let value = found.get(nodeId)
    if (!value) {
      value = { linked: 0, found: 0 }
      found.set(nodeId, value)
    }
    return value
  }

  if (detector) {
    const nodes = db
      .prepare("SELECT id, content_text FROM node WHERE content_text <> ''")
      .all() as unknown as Array<{ id: number; content_text: string }>
    for (const node of nodes) {
      const count = countMatches(detector, node.content_text.normalize('NFC'))
      if (count > 0) entry(node.id).found = count
    }
  }
  const linkedNodes = db
    .prepare('SELECT id, content_json FROM node WHERE content_json LIKE ?')
    .all(`%"entityId":${entityId}%`) as unknown as Array<{ id: number; content_json: string }>
  for (const node of linkedNodes) {
    const count = countMentionLinks(node.content_json).get(entityId) ?? 0
    if (count > 0) entry(node.id).linked = count
  }

  db.prepare('DELETE FROM mention WHERE entity_id = ? AND manual = 0').run(entityId)
  db.prepare('UPDATE mention SET linked = 0, found = 0 WHERE entity_id = ?').run(entityId)
  const upsert = db.prepare(
    `INSERT INTO mention (node_id, entity_id, linked, found, manual) VALUES (?, ?, ?, ?, 0)
     ON CONFLICT(node_id, entity_id) DO UPDATE SET linked = excluded.linked, found = excluded.found`
  )
  for (const [nodeId, value] of found) upsert.run(nodeId, entityId, value.linked, value.found)
}

/** Scènes (hors corbeille) où apparaît une fiche, dans l'ordre d'écriture du plan. */
export function listOccurrences(db: DatabaseSync, entityId: number): Occurrence[] {
  getEntitySummary(db, entityId)
  const nodes = db
    .prepare('SELECT id, parent_id, title, kind, position, trashed_at FROM node')
    .all() as unknown as Array<{
    id: number
    parent_id: number | null
    title: string
    kind: string
    position: number
    trashed_at: string | null
  }>
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const pathOf = (id: number): { path: string; order: number[] } => {
    const titles: string[] = []
    const order: number[] = []
    let cursor = byId.get(id)?.parent_id ?? null
    for (let depth = 0; cursor !== null && depth < 20; depth++) {
      const parent = byId.get(cursor)
      if (!parent) break
      titles.unshift(parent.title)
      order.unshift(parent.position)
      cursor = parent.parent_id
    }
    return { path: titles.join(' › '), order }
  }
  const rows = db
    .prepare('SELECT node_id, linked, found, manual FROM mention WHERE entity_id = ?')
    .all(entityId) as unknown as Array<{
    node_id: number
    linked: number
    found: number
    manual: number
  }>
  const items: Array<Occurrence & { order: number[] }> = []
  for (const r of rows) {
    const node = byId.get(r.node_id)
    if (!node || node.trashed_at !== null) continue
    const { path, order } = pathOf(node.id)
    items.push({
      nodeId: node.id,
      title: node.title,
      path,
      linked: r.linked,
      found: r.found,
      manual: r.manual === 1,
      order: [...order, node.position]
    })
  }
  items.sort((a, b) => {
    const length = Math.max(a.order.length, b.order.length)
    for (let i = 0; i < length; i++) {
      const diff = (a.order[i] ?? -1) - (b.order[i] ?? -1)
      if (diff !== 0) return diff
    }
    return 0
  })
  return items.map((item) => ({
    nodeId: item.nodeId,
    title: item.title,
    path: item.path,
    linked: item.linked,
    found: item.found,
    manual: item.manual
  }))
}

/** Fiches présentes dans une scène (liens @, occurrences du nom, présence indiquée). */
export function listSceneEntities(db: DatabaseSync, nodeId: number): SceneEntity[] {
  const rows = db
    .prepare(
      `SELECT m.entity_id, m.linked, m.found, m.manual FROM mention m
       JOIN entity e ON e.id = m.entity_id
       WHERE m.node_id = ? AND e.trashed_at IS NULL ORDER BY e.name COLLATE NOCASE`
    )
    .all(nodeId) as unknown as Array<{
    entity_id: number
    linked: number
    found: number
    manual: number
  }>
  return rows.map((r) => ({
    entityId: r.entity_id,
    linked: r.linked,
    found: r.found,
    manual: r.manual === 1
  }))
}

/** Indique (ou retire) à la main la présence d'une fiche dans une scène. */
export function setScenePresence(
  db: DatabaseSync,
  nodeId: number,
  entityId: number,
  present: boolean
): void {
  if (!db.prepare('SELECT 1 AS x FROM node WHERE id = ?').get(nodeId)) {
    throw new AppError('node-not-found')
  }
  const entity = getEntitySummary(db, entityId)
  if (entity.trashed) throw new AppError('invalid-input')
  if (present) {
    db.prepare(
      `INSERT INTO mention (node_id, entity_id, linked, found, manual) VALUES (?, ?, 0, 0, 1)
       ON CONFLICT(node_id, entity_id) DO UPDATE SET manual = 1`
    ).run(nodeId, entityId)
  } else {
    db.prepare('UPDATE mention SET manual = 0 WHERE node_id = ? AND entity_id = ?').run(
      nodeId,
      entityId
    )
    db.prepare(
      'DELETE FROM mention WHERE node_id = ? AND entity_id = ? AND linked = 0 AND found = 0 AND manual = 0'
    ).run(nodeId, entityId)
  }
}

// ───────────────────────── Dictionnaire personnel ─────────────────────────

/**
 * Aligne les mots `source = 'world'` du dictionnaire sur les noms et surnoms des fiches
 * actives : mots ajoutés, mots devenus inutiles retirés (renommage, corbeille, suppression).
 * Un mot déjà ajouté par l'auteur reste à lui. Retourne vrai si le dictionnaire a changé.
 */
export function syncWorldDictionary(db: DatabaseSync, now: Date): boolean {
  const desired = new Set<string>()
  const rows = db
    .prepare('SELECT name, aliases FROM entity WHERE trashed_at IS NULL')
    .all() as unknown as Array<{ name: string; aliases: string }>
  for (const row of rows) {
    for (const raw of [row.name, ...toStringList(row.aliases)]) {
      const word = normalizeDictionaryWord(raw).normalize('NFC')
      if (word.length === 0 || word.length > MAX_DICTIONARY_WORD_LENGTH) continue
      if (dictionaryTokens(word).length === 0) continue
      desired.add(word)
    }
  }
  const current = db
    .prepare("SELECT id, word FROM dictionary_word WHERE source = 'world'")
    .all() as unknown as Array<{ id: number; word: string }>
  let changed = false
  const remove = db.prepare('DELETE FROM dictionary_word WHERE id = ?')
  const have = new Set<string>()
  for (const entry of current) {
    if (desired.has(entry.word)) have.add(entry.word)
    else {
      remove.run(entry.id)
      changed = true
    }
  }
  const total = db.prepare('SELECT COUNT(*) AS n FROM dictionary_word').get() as { n: number }
  let count = total.n
  const insert = db.prepare(
    "INSERT OR IGNORE INTO dictionary_word (word, source, created_at) VALUES (?, 'world', ?)"
  )
  for (const word of desired) {
    if (have.has(word)) continue
    if (count >= MAX_DICTIONARY_WORDS) break // dictionnaire plein : on garde ce qui est déjà là
    const result = insert.run(word, now.toISOString())
    if (Number(result.changes) > 0) {
      count++
      changed = true
    }
  }
  return changed
}
