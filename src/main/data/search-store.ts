import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import { parseNodeTitle, LIMITS } from '@shared/validation'
import {
  compileMatcher,
  docBlocks,
  expandReplacement,
  makeContext,
  parseDoc,
  replaceInDoc,
  replaceInText,
  usesGroups,
  fold,
  type Matcher
} from '@shared/search-engine'
import {
  EXCLUDE_ALL,
  hasPlanFilter,
  hitKey,
  REPLACE_MAX_PER_BLOCK,
  SEARCH_LIMITS,
  type ReplaceBatch,
  type ReplaceRequest,
  type SavedSearch,
  type SearchField,
  type SearchFilters,
  type SearchGroup,
  type SearchHit,
  type SearchQuery,
  type SearchResults,
  type SearchSource
} from '@shared/search'
import { parseSearchQuery } from '@shared/search-validation'
import { localDay, writeContent } from './node-store'

/**
 * Recherche et remplacement dans le projet (SQL + lecture des données). La logique de
 * correspondance est dans `@shared/search-engine` (pure). Ce module ne contient aucun appel
 * Electron ; le délai de garde est appliqué par l'appelant (`search-guard`).
 */

type Row = Record<string, string | number | bigint | Uint8Array | null>

// ───────────────────────── Chargement des éléments ─────────────────────────

interface NodeData {
  id: number
  parentId: number | null
  position: number
  kind: string
  title: string
  synopsis: string
  notes: string
  statusId: number | null
  pov: string
  location: string
  updatedAt: string
  contentJson: string
}

function loadNodes(db: DatabaseSync): NodeData[] {
  const rows = db
    .prepare(
      `SELECT id, parent_id, position, kind, title, synopsis, notes, status_id, pov, location,
              updated_at, content_json
         FROM node WHERE trashed_at IS NULL`
    )
    .all() as Row[]
  return rows.map((r) => ({
    id: r['id'] as number,
    parentId: (r['parent_id'] as number | null) ?? null,
    position: r['position'] as number,
    kind: r['kind'] as string,
    title: r['title'] as string,
    synopsis: r['synopsis'] as string,
    notes: r['notes'] as string,
    statusId: (r['status_id'] as number | null) ?? null,
    pov: r['pov'] as string,
    location: r['location'] as string,
    updatedAt: r['updated_at'] as string,
    contentJson: r['content_json'] as string
  }))
}

function foldedLower(text: string): string {
  return fold(text, false).text.toLowerCase()
}

function dayOf(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : localDay(date)
}

function inDayRange(iso: string, filters: SearchFilters): boolean {
  if (filters.modifiedFrom === null && filters.modifiedTo === null) return true
  const day = dayOf(iso)
  if (day === '') return false
  if (filters.modifiedFrom !== null && day < filters.modifiedFrom) return false
  if (filters.modifiedTo !== null && day > filters.modifiedTo) return false
  return true
}

function idsOf(db: DatabaseSync, sql: string, ids: readonly number[]): Set<number> {
  const marks = ids.map(() => '?').join(',')
  const rows = db.prepare(sql.replace('(?)', `(${marks})`)).all(...ids) as { id: number }[]
  return new Set(rows.map((r) => r.id))
}

/** Éléments du plan (hors corbeille) qui passent les filtres, dans l'ordre du plan. */
function candidateNodes(
  db: DatabaseSync,
  filters: SearchFilters,
  all: readonly NodeData[] = loadNodes(db)
): NodeData[] {
  const byParent = new Map<number | null, NodeData[]>()
  for (const n of all) {
    const list = byParent.get(n.parentId) ?? []
    list.push(n)
    byParent.set(n.parentId, list)
  }
  for (const list of byParent.values()) list.sort((a, b) => a.position - b.position || a.id - b.id)

  const excluded = new Set(filters.excludedNodeIds)
  const withTag =
    filters.tagIds.length > 0
      ? idsOf(db, 'SELECT DISTINCT node_id AS id FROM node_tag WHERE tag_id IN (?)', filters.tagIds)
      : null
  const withEntity =
    filters.entityIds.length > 0
      ? idsOf(
          db,
          'SELECT DISTINCT node_id AS id FROM mention WHERE entity_id IN (?)',
          filters.entityIds
        )
      : null
  const statuses = filters.statusIds.length > 0 ? new Set(filters.statusIds) : null
  const pov = filters.pov === '' ? null : foldedLower(filters.pov)
  const location = filters.location === '' ? null : foldedLower(filters.location)

  const ordered: NodeData[] = []
  const visit = (parentId: number | null, inScope: boolean, skipped: boolean): void => {
    for (const node of byParent.get(parentId) ?? []) {
      const scope = inScope || node.id === filters.underNodeId
      const skip = skipped || excluded.has(node.id)
      if (scope && !skip) ordered.push(node)
      visit(node.id, scope, skip)
    }
  }
  visit(null, filters.underNodeId === null, false)

  return ordered.filter(
    (n) =>
      (statuses === null || (n.statusId !== null && statuses.has(n.statusId))) &&
      (withTag === null || withTag.has(n.id)) &&
      (withEntity === null || withEntity.has(n.id)) &&
      (pov === null || foldedLower(n.pov).includes(pov)) &&
      (location === null || foldedLower(n.location).includes(location)) &&
      inDayRange(n.updatedAt, filters)
  )
}

/** Chemin lisible d'un élément du plan (ses parents, du plus haut au plus bas). */
function pathOf(nodes: ReadonlyMap<number, NodeData>, node: NodeData): string {
  const names: string[] = []
  let parentId = node.parentId
  while (parentId !== null) {
    const parent = nodes.get(parentId)
    if (!parent) break
    names.unshift(parent.title)
    parentId = parent.parentId
  }
  return names.join(' › ')
}

// ───────────────────────── Recherche ─────────────────────────

interface FieldText {
  field: SearchField
  detail: string
  block: number
  text: string
}

class Collector {
  readonly groups: SearchGroup[] = []
  total = 0
  truncated = false

  /** Plein : on ne démarre plus de nouvel élément (ceux déjà listés restent complets). */
  get full(): boolean {
    return this.total >= SEARCH_LIMITS.maxHits
  }

  scan(
    base: Omit<SearchGroup, 'hitCount' | 'hits'>,
    texts: readonly FieldText[],
    matcher: Matcher,
    options: { replacement: string | null; regex: boolean }
  ): void {
    if (this.full) {
      this.truncated = true
      return
    }
    const hits: SearchHit[] = []
    let count = 0
    for (const item of texts) {
      if (item.text === '') continue
      for (const span of matcher.findAll(item.text, SEARCH_LIMITS.maxHitsPerBlock)) {
        count++
        if (hits.length >= SEARCH_LIMITS.maxHitsPerGroup) continue
        const hit: SearchHit = {
          key: hitKey(item.field, item.detail, item.block, span.start),
          field: item.field,
          detail: item.detail,
          block: item.block,
          start: span.start,
          end: span.end,
          ...makeContext(item.text, span.start, span.end, SEARCH_LIMITS.contextChars)
        }
        if (options.replacement !== null) {
          hit.replacement = expandReplacement(options.replacement, span, options.regex)
        }
        hits.push(hit)
      }
    }
    if (count === 0) return
    this.total += count
    this.groups.push({ ...base, hitCount: count, hits })
  }
}

function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function stringMap(raw: unknown): [string, string][] {
  const value = parseJson(raw)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return []
  return Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string')
}

function objectList(raw: unknown): Record<string, unknown>[] {
  const value = parseJson(raw)
  return Array.isArray(value)
    ? value.filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
    : []
}

/** Textes d'un élément du plan, dans l'ordre d'affichage. */
function nodeTexts(node: NodeData, sources: readonly SearchSource[]): FieldText[] {
  const texts: FieldText[] = []
  if (sources.includes('outline')) {
    texts.push(
      { field: 'title', detail: '', block: 0, text: node.title },
      { field: 'synopsis', detail: '', block: 0, text: node.synopsis },
      { field: 'notes', detail: '', block: 0, text: node.notes }
    )
  }
  if (sources.includes('manuscript')) {
    const doc = parseDoc(node.contentJson)
    if (doc) {
      docBlocks(doc).forEach((block, index) => {
        texts.push({ field: 'text', detail: '', block: index, text: block.text })
      })
    }
  }
  return texts
}

function scanNodes(
  db: DatabaseSync,
  query: SearchQuery,
  matcher: Matcher,
  collector: Collector,
  replacement: string | null
): void {
  if (!query.sources.includes('manuscript') && !query.sources.includes('outline')) return
  const all = loadNodes(db)
  const nodes = candidateNodes(db, query.filters, all)
  const byId = new Map(all.map((n) => [n.id, n]))
  for (const node of nodes) {
    if (collector.full) {
      collector.truncated = true
      return
    }
    collector.scan(
      {
        source: query.sources.includes('manuscript') ? 'manuscript' : 'outline',
        target: 'node',
        id: node.id,
        title: node.title,
        path: pathOf(byId, node),
        revision: node.updatedAt
      },
      nodeTexts(node, query.sources),
      matcher,
      { replacement, regex: query.options.regex }
    )
  }
}

function scanWorld(
  db: DatabaseSync,
  query: SearchQuery,
  matcher: Matcher,
  collector: Collector,
  replacement: string | null
): void {
  const rows = db
    .prepare(
      `SELECT e.id, e.name, e.aliases, e.summary, e.fields, e.answers, e.custom, e.timeline,
              e.notes, e.updated_at, c.singular
         FROM entity e JOIN entity_category c ON c.id = e.category_id
        WHERE e.trashed_at IS NULL ORDER BY e.name COLLATE NOCASE, e.id`
    )
    .all() as Row[]
  for (const r of rows) {
    if (!inDayRange(r['updated_at'] as string, query.filters)) continue
    const texts: FieldText[] = [
      { field: 'name', detail: '', block: 0, text: r['name'] as string },
      { field: 'summary', detail: '', block: 0, text: r['summary'] as string }
    ]
    const aliases = parseJson(r['aliases'])
    if (Array.isArray(aliases)) {
      aliases.forEach((alias, i) => {
        if (typeof alias === 'string') {
          texts.push({ field: 'alias', detail: String(i), block: 0, text: alias })
        }
      })
    }
    for (const [key, text] of stringMap(r['fields'])) {
      texts.push({ field: 'field', detail: key, block: 0, text })
    }
    for (const [key, text] of stringMap(r['answers'])) {
      texts.push({ field: 'answer', detail: key, block: 0, text })
    }
    objectList(r['custom']).forEach((c, i) => {
      const label = typeof c['label'] === 'string' ? c['label'] : ''
      if (typeof c['value'] === 'string') {
        texts.push({ field: 'custom', detail: `${i}:${label}`, block: 0, text: c['value'] })
      }
    })
    objectList(r['timeline']).forEach((ev, i) => {
      if (typeof ev['when'] === 'string') {
        texts.push({ field: 'timeline', detail: `${i}:when`, block: 0, text: ev['when'] })
      }
      if (typeof ev['what'] === 'string') {
        texts.push({ field: 'timeline', detail: `${i}:what`, block: 0, text: ev['what'] })
      }
    })
    texts.push({ field: 'notes', detail: '', block: 0, text: r['notes'] as string })
    collector.scan(
      {
        source: 'world',
        target: 'entity',
        id: r['id'] as number,
        title: r['name'] as string,
        path: r['singular'] as string,
        revision: r['updated_at'] as string
      },
      texts,
      matcher,
      { replacement, regex: query.options.regex }
    )
    if (collector.full) {
      collector.truncated = true
      return
    }
  }
}

function scanResearch(
  db: DatabaseSync,
  query: SearchQuery,
  matcher: Matcher,
  collector: Collector,
  replacement: string | null
): void {
  const withTag =
    query.filters.tagIds.length > 0
      ? idsOf(
          db,
          'SELECT DISTINCT item_id AS id FROM research_item_tag WHERE tag_id IN (?)',
          query.filters.tagIds
        )
      : null
  const rows = db
    .prepare(
      `SELECT i.id, i.kind, i.title, i.body, i.url, i.source, i.caption, i.updated_at,
              a.name AS file_name, t.text AS file_text
         FROM research_item i
         LEFT JOIN asset a ON a.id = i.asset_id
         LEFT JOIN research_text t ON t.item_id = i.id
        WHERE i.trashed_at IS NULL ORDER BY i.title COLLATE NOCASE, i.id`
    )
    .all() as Row[]
  for (const r of rows) {
    const id = r['id'] as number
    if (withTag !== null && !withTag.has(id)) continue
    if (!inDayRange(r['updated_at'] as string, query.filters)) continue
    const texts: FieldText[] = [
      { field: 'title', detail: '', block: 0, text: r['title'] as string },
      { field: 'caption', detail: '', block: 0, text: r['caption'] as string },
      { field: 'source', detail: '', block: 0, text: r['source'] as string },
      { field: 'url', detail: '', block: 0, text: r['url'] as string },
      { field: 'body', detail: '', block: 0, text: r['body'] as string }
    ]
    if (typeof r['file_name'] === 'string') {
      texts.push({ field: 'file', detail: 'name', block: 0, text: r['file_name'] })
    }
    if (typeof r['file_text'] === 'string') {
      // Le contenu d'un fichier est découpé par ligne : les extraits restent courts et lisibles.
      r['file_text'].split('\n').forEach((line, i) => {
        texts.push({ field: 'file', detail: 'content', block: i, text: line })
      })
    }
    collector.scan(
      {
        source: 'research',
        target: 'research',
        id,
        title: r['title'] as string,
        path: r['kind'] as string,
        revision: r['updated_at'] as string
      },
      texts,
      matcher,
      { replacement, regex: query.options.regex }
    )
    if (collector.full) {
      collector.truncated = true
      return
    }
  }
}

/**
 * Lance une recherche. `replacement` (facultatif) ajoute à chaque occurrence le texte qui la
 * remplacerait (aperçu). Les filtres du plan écartent le Monde et la Recherche, qui n'ont ni
 * statut, ni point de vue, ni place dans le plan.
 */
export function runSearch(
  db: DatabaseSync,
  query: SearchQuery,
  replacement: string | null,
  clock: () => number = Date.now
): SearchResults {
  const started = clock()
  const matcher = compileMatcher(
    query.text,
    query.options,
    replacement !== null && usesGroups(replacement)
  )
  const collector = new Collector()
  const planFiltered = hasPlanFilter(query.filters)

  scanNodes(db, query, matcher, collector, replacement)
  if (query.sources.includes('world') && !planFiltered && query.filters.tagIds.length === 0) {
    scanWorld(db, query, matcher, collector, replacement)
  }
  if (query.sources.includes('research') && !planFiltered) {
    scanResearch(db, query, matcher, collector, replacement)
  }
  return {
    groups: collector.groups,
    totalHits: collector.total,
    truncated: collector.truncated,
    elapsedMs: clock() - started
  }
}

// ───────────────────────── Remplacement ─────────────────────────

export interface PlannedReplacement {
  nodeId: number
  title: string | null
  synopsis: string | null
  notes: string | null
  content: string | null
  hits: number
}

export interface ReplacePlan {
  changes: PlannedReplacement[]
  hits: number
  stale: number
}

/**
 * Calcule les remplacements SANS rien écrire. Seuls les éléments que l'aperçu a montrés
 * (`revisions`) sont touchés, et seulement s'ils n'ont pas changé depuis : on ne remplace
 * jamais ce que l'auteur n'a pas vu.
 */
export function planReplacement(db: DatabaseSync, request: ReplaceRequest): ReplacePlan {
  const { query, replacement } = request
  const matcher = compileMatcher(query.text, query.options, usesGroups(replacement))
  const regex = query.options.regex
  const includeText = query.sources.includes('manuscript')
  const includeOutline = query.sources.includes('outline')
  const excluded = new Set(request.excluded)

  const plan: ReplacePlan = { changes: [], hits: 0, stale: 0 }
  if (!includeText && !includeOutline) return plan

  for (const node of candidateNodes(db, query.filters)) {
    const seen = request.revisions[String(node.id)]
    if (seen === undefined) continue
    if (seen !== node.updatedAt) {
      plan.stale++
      continue
    }
    if (excluded.has(`${node.id}|${EXCLUDE_ALL}`)) continue
    const accepts = (field: SearchField, block: number) => (start: number) =>
      !excluded.has(`${node.id}|${hitKey(field, '', block, start)}`)

    const change: PlannedReplacement = {
      nodeId: node.id,
      title: null,
      synopsis: null,
      notes: null,
      content: null,
      hits: 0
    }
    if (includeOutline) {
      const title = replaceInText(
        node.title,
        matcher,
        replacement,
        regex,
        accepts('title', 0),
        SEARCH_LIMITS.maxHitsPerBlock
      )
      // Un titre vidé ou trop long n'est pas remplacé : l'élément garde son titre.
      if (title.count > 0) {
        try {
          if (parseNodeTitle(title.text) !== '') {
            change.title = title.text
            change.hits += title.count
          }
        } catch {
          /* titre invalide : laissé tel quel */
        }
      }
      const synopsis = replaceInText(
        node.synopsis,
        matcher,
        replacement,
        regex,
        accepts('synopsis', 0),
        SEARCH_LIMITS.maxHitsPerBlock
      )
      if (synopsis.count > 0 && synopsis.text.length <= LIMITS.nodeSynopsis) {
        change.synopsis = synopsis.text
        change.hits += synopsis.count
      }
      const notes = replaceInText(
        node.notes,
        matcher,
        replacement,
        regex,
        accepts('notes', 0),
        SEARCH_LIMITS.maxHitsPerBlock
      )
      if (notes.count > 0 && notes.text.length <= LIMITS.nodeNotes) {
        change.notes = notes.text
        change.hits += notes.count
      }
    }
    if (includeText) {
      const content = replaceInDoc(
        node.contentJson,
        matcher,
        replacement,
        regex,
        (block, start) => !excluded.has(`${node.id}|${hitKey('text', '', block, start)}`),
        REPLACE_MAX_PER_BLOCK
      )
      if (content.count > 0) {
        change.content = content.json
        change.hits += content.count
      }
    }
    if (change.hits > 0) {
      plan.changes.push(change)
      plan.hits += change.hits
    }
  }
  return plan
}

/** Écrit un plan de remplacement (dans une transaction ouverte) et mémorise l'état d'avant. */
export function applyReplacement(
  db: DatabaseSync,
  plan: ReplacePlan,
  request: ReplaceRequest,
  now: Date
): number {
  const stamp = now.toISOString()
  const batch = db
    .prepare(
      'INSERT INTO replace_batch (search, replacement, hits, created_at) VALUES (?, ?, ?, ?)'
    )
    .run(request.query.text, request.replacement, plan.hits, stamp)
  const batchId = Number(batch.lastInsertRowid)

  const select = db.prepare('SELECT title, synopsis, notes, content_json FROM node WHERE id = ?')
  const remember = db.prepare(
    `INSERT INTO replace_change
       (batch_id, node_id, before_title, before_synopsis, before_notes, before_content, after_updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
  for (const change of plan.changes) {
    const before = select.get(change.nodeId) as Row | undefined
    if (!before) throw new AppError('node-not-found')
    remember.run(
      batchId,
      change.nodeId,
      change.title === null ? null : (before['title'] as string),
      change.synopsis === null ? null : (before['synopsis'] as string),
      change.notes === null ? null : (before['notes'] as string),
      change.content === null ? null : (before['content_json'] as string),
      stamp
    )
    writeFields(db, change.nodeId, change, stamp)
    // Déplacer ou corriger du texte n'est pas en écrire : le journal d'écriture ne bouge pas.
    if (change.content !== null) writeContent(db, change.nodeId, change.content, now, false)
  }
  pruneHistory(db)
  return batchId
}

function writeFields(
  db: DatabaseSync,
  nodeId: number,
  fields: { title: string | null; synopsis: string | null; notes: string | null },
  stamp: string
): void {
  const columns: [string, string][] = []
  if (fields.title !== null) columns.push(['title', fields.title])
  if (fields.synopsis !== null) columns.push(['synopsis', fields.synopsis])
  if (fields.notes !== null) columns.push(['notes', fields.notes])
  if (columns.length === 0) return
  // Les noms de colonnes viennent de la liste fermée ci-dessus, jamais de l'entrée.
  db.prepare(
    `UPDATE node SET ${columns.map(([c]) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`
  ).run(...columns.map(([, v]) => v), stamp, nodeId)
}

function pruneHistory(db: DatabaseSync): void {
  db.prepare(
    `DELETE FROM replace_batch WHERE id NOT IN
       (SELECT id FROM replace_batch ORDER BY id DESC LIMIT ?)`
  ).run(SEARCH_LIMITS.replaceHistory)
}

export function listReplaceBatches(db: DatabaseSync): ReplaceBatch[] {
  const rows = db
    .prepare(
      `SELECT b.id, b.search, b.replacement, b.hits, b.created_at, b.undone_at,
              (SELECT COUNT(*) FROM replace_change c WHERE c.batch_id = b.id) AS nodes
         FROM replace_batch b ORDER BY b.id DESC`
    )
    .all() as Row[]
  return rows.map((r) => ({
    id: r['id'] as number,
    search: r['search'] as string,
    replacement: r['replacement'] as string,
    hits: r['hits'] as number,
    nodes: r['nodes'] as number,
    createdAt: r['created_at'] as string,
    undone: r['undone_at'] !== null
  }))
}

/**
 * Annule un remplacement : chaque élément retrouve son contenu d'avant, sauf ceux qui ont été
 * modifiés depuis (on ne perd jamais un texte écrit après le remplacement).
 */
export function undoReplacement(
  db: DatabaseSync,
  batchId: number,
  now: Date
): { restored: number; skipped: number } {
  const batch = db.prepare('SELECT undone_at FROM replace_batch WHERE id = ?').get(batchId) as
    Row | undefined
  if (!batch || batch['undone_at'] !== null) throw new AppError('replace-batch-not-found')

  const changes = db
    .prepare('SELECT * FROM replace_change WHERE batch_id = ? ORDER BY node_id')
    .all(batchId) as Row[]
  const stamp = now.toISOString()
  let restored = 0
  let skipped = 0
  for (const c of changes) {
    const nodeId = c['node_id'] as number
    const current = db.prepare('SELECT updated_at FROM node WHERE id = ?').get(nodeId) as
      Row | undefined
    if (!current || current['updated_at'] !== c['after_updated_at']) {
      skipped++
      continue
    }
    writeFields(
      db,
      nodeId,
      {
        title: c['before_title'] as string | null,
        synopsis: c['before_synopsis'] as string | null,
        notes: c['before_notes'] as string | null
      },
      stamp
    )
    if (typeof c['before_content'] === 'string') {
      writeContent(db, nodeId, c['before_content'], now, false)
    }
    restored++
  }
  db.prepare('UPDATE replace_batch SET undone_at = ? WHERE id = ?').run(stamp, batchId)
  return { restored, skipped }
}

// ───────────────────────── Recherches enregistrées ─────────────────────────

function toSaved(r: Row): SavedSearch | null {
  try {
    return {
      id: r['id'] as number,
      name: r['name'] as string,
      position: r['position'] as number,
      query: parseSearchQuery(JSON.parse(r['query'] as string))
    }
  } catch {
    return null // requête illisible : ignorée plutôt que de bloquer la liste
  }
}

export function listSavedSearches(db: DatabaseSync): SavedSearch[] {
  const rows = db.prepare('SELECT * FROM saved_search ORDER BY position, id').all() as Row[]
  return rows.map(toSaved).filter((s): s is SavedSearch => s !== null)
}

export function createSavedSearch(
  db: DatabaseSync,
  name: string,
  query: SearchQuery,
  now: Date
): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM saved_search').get() as { n: number }
  if (count.n >= SEARCH_LIMITS.savedSearches) throw new AppError('limit-reached')
  if (db.prepare('SELECT 1 AS x FROM saved_search WHERE name = ?').get(name)) {
    throw new AppError('already-exists')
  }
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM saved_search').get() as {
    p: number
  }
  db.prepare(
    'INSERT INTO saved_search (name, query, position, created_at) VALUES (?, ?, ?, ?)'
  ).run(name, JSON.stringify(query), last.p + 1, now.toISOString())
}

export function updateSavedSearch(
  db: DatabaseSync,
  id: number,
  patch: { name?: string; query?: SearchQuery }
): void {
  if (!db.prepare('SELECT 1 AS x FROM saved_search WHERE id = ?').get(id)) {
    throw new AppError('saved-search-not-found')
  }
  if (patch.name !== undefined) {
    const clash = db
      .prepare('SELECT id FROM saved_search WHERE name = ? AND id <> ?')
      .get(patch.name, id)
    if (clash) throw new AppError('already-exists')
    db.prepare('UPDATE saved_search SET name = ? WHERE id = ?').run(patch.name, id)
  }
  if (patch.query !== undefined) {
    db.prepare('UPDATE saved_search SET query = ? WHERE id = ?').run(
      JSON.stringify(patch.query),
      id
    )
  }
}

export function deleteSavedSearch(db: DatabaseSync, id: number): void {
  const result = db.prepare('DELETE FROM saved_search WHERE id = ?').run(id)
  if (Number(result.changes) === 0) throw new AppError('saved-search-not-found')
}
