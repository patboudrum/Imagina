import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import {
  type BackupInfo,
  type BackupReason,
  type ManuscriptItem,
  type NewProjectInput,
  type NodeDetail,
  type NodeKind,
  type NodeMetaPatch,
  type NodeSummary,
  type OpenedProject,
  type PlanChange,
  type ProjectMeta,
  type ProjectStatus,
  type ProjectTag,
  type RecoveryStatus,
  type SaveContentResult,
  type SnapshotDetail,
  type SnapshotInfo,
  type StatusChange,
  type TagChange
} from '@shared/project'
import { sanitizeGrammarOptions, type DictionaryWord, type IgnoredRule } from '@shared/grammar'
import { isDocJson } from '@shared/prosemirror-text'
import { parseNodeTitle } from '@shared/validation'
import { createBackup, healthyBackupsNewestFirst, listBackups } from './backups'
import { isIntegrityOk, openDatabase } from './database'
import * as grammarStore from './grammar-store'
import * as labels from './labels'
import { getSchemaVersion, LATEST_VERSION, migrate, needsMigration } from './migrations'
import { getRow, getSummary, listNodes, localDay, writeContent } from './node-store'
import * as plan from './plan-ops'
import * as snapshots from './snapshots'
import { ASSETS_DIR, BACKUPS_DIR, DB_FILE, uniqueProjectDir } from './project-folder'

const SETTING_CLEAN = 'session.clean'
const SETTING_DAILY_GOAL = 'goal.daily'
const SETTING_GRAMMAR_ENABLED = 'grammar.enabled'
const SETTING_GRAMMAR_OPTIONS = 'grammar.options'
/** Taille maximale d'un document enregistré (protège contre une entrée aberrante). */
const MAX_CONTENT_BYTES = 20 * 1024 * 1024
/** À l'ouverture, une sauvegarde est faite si la dernière date de plus d'une heure. */
const OPEN_BACKUP_MIN_AGE_MS = 3600 * 1000

export interface SessionOptions {
  /** Horloge injectable (tests). */
  now?: () => Date
}

type Row = Record<string, string | number | bigint | Uint8Array | null>

export { localDay }

function getSetting(db: DatabaseSync, key: string): string | null {
  const row = db.prepare('SELECT value FROM setting WHERE key = ?').get(key) as
    { value: string } | undefined
  return row?.value ?? null
}

function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value)
}

/**
 * Session de travail sur UN projet ouvert : possède la base SQLite et expose les opérations de
 * données. Aucune dépendance à Electron (testable seule). Toutes les écritures sont des
 * transactions : en cas d'arrêt brutal, une modification est soit complète, soit absente.
 */
export class ProjectSession {
  private closed = false
  private dirtySinceBackup = false

  private constructor(
    readonly dir: string,
    private readonly db: DatabaseSync,
    private readonly now: () => Date,
    readonly recovery: RecoveryStatus
  ) {}

  // ───────────────────────── Création / ouverture ─────────────────────────

  /** Crée un nouveau projet dans `parentDir` (dossier « Titre.imagina »). */
  static create(
    parentDir: string,
    input: NewProjectInput,
    options: SessionOptions = {}
  ): ProjectSession {
    const now = options.now ?? ((): Date => new Date())
    const dir = uniqueProjectDir(parentDir, input.title)
    mkdirSync(dir, { recursive: true })
    mkdirSync(join(dir, ASSETS_DIR), { recursive: true })
    mkdirSync(join(dir, BACKUPS_DIR), { recursive: true })

    let db: DatabaseSync | null = null
    try {
      db = openDatabase(join(dir, DB_FILE))
      migrate(db)
      const stamp = now().toISOString()
      db.prepare(
        `INSERT INTO project (id, title, author, genre, kind, synopsis, word_goal, language, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, 'fr', ?, ?)`
      ).run(
        input.title,
        input.author,
        input.genre,
        input.kind,
        input.synopsis,
        input.wordGoal,
        stamp,
        stamp
      )
      setSetting(db, SETTING_CLEAN, 'false')
    } catch (error) {
      try {
        db?.close()
      } catch {
        /* rien à faire */
      }
      rmSync(dir, { recursive: true, force: true })
      throw error instanceof AppError ? error : new AppError('io-error', String(error))
    }
    return new ProjectSession(dir, db, now, { kind: 'none' })
  }

  /** Ouvre un projet existant : détection de fermeture brutale, vérification, migrations. */
  static open(dir: string, options: SessionOptions = {}): ProjectSession {
    const now = options.now ?? ((): Date => new Date())
    const dbPath = join(dir, DB_FILE)
    if (!existsSync(dbPath)) throw new AppError('not-a-project')

    let db: DatabaseSync | null = null
    let unclean = false
    let needsRestore = false
    try {
      db = openDatabase(dbPath)
      const hasProject = db
        .prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'project'")
        .get()
      if (!hasProject) throw new AppError('not-a-project')
      unclean = getSetting(db, SETTING_CLEAN) === 'false'
      // Après une fermeture brutale, on vérifie l'intégrité complète de la base.
      if (unclean && !isIntegrityOk(db)) throw new Error('integrity check failed')
    } catch (error) {
      try {
        db?.close()
      } catch {
        /* rien à faire */
      }
      db = null
      if (error instanceof AppError) throw error
      needsRestore = true
    }

    let recovery: RecoveryStatus = unclean ? { kind: 'unclean-shutdown' } : { kind: 'none' }
    if (needsRestore || db === null) {
      const backup = ProjectSession.restoreFromBackup(dir, now())
      db = openDatabase(dbPath)
      recovery = { kind: 'restored-from-backup', backup }
    }

    try {
      if (getSchemaVersion(db) > LATEST_VERSION) throw new AppError('project-too-new')
      if (needsMigration(db)) {
        createBackup(db, join(dir, BACKUPS_DIR), 'pre-migration', now())
      }
      migrate(db)
    } catch (error) {
      try {
        db.close()
      } catch {
        /* rien à faire */
      }
      throw error
    }

    const session = new ProjectSession(dir, db, now, recovery)
    setSetting(db, SETTING_CLEAN, 'false')
    if (recovery.kind !== 'restored-from-backup') session.backupIfStale()
    return session
  }

  /** Remplace une base illisible par la plus récente sauvegarde saine (l'originale est conservée). */
  private static restoreFromBackup(dir: string, now: Date): string {
    const backupsDir = join(dir, BACKUPS_DIR)
    const [latest] = healthyBackupsNewestFirst(backupsDir)
    if (!latest) throw new AppError('project-corrupt')
    const stamp = now.toISOString().replace(/[:.]/g, '-')
    const dbPath = join(dir, DB_FILE)
    for (const suffix of ['', '-wal', '-shm']) {
      const file = `${dbPath}${suffix}`
      if (existsSync(file)) renameSync(file, `${file}.corrupt-${stamp}`)
    }
    copyFileSync(join(backupsDir, latest.fileName), dbPath)
    return latest.fileName
  }

  // ───────────────────────── Utilitaires internes ─────────────────────────

  private assertOpen(): void {
    if (this.closed) throw new AppError('no-project')
  }

  private transaction<T>(fn: () => T): T {
    this.assertOpen()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private backupIfStale(): void {
    const [latest] = listBackups(join(this.dir, BACKUPS_DIR))
    const age = latest ? this.now().getTime() - Date.parse(latest.createdAt) : Infinity
    if (age > OPEN_BACKUP_MIN_AGE_MS) this.createBackup('open')
  }

  // ───────────────────────── Projet ─────────────────────────

  getMeta(): ProjectMeta {
    this.assertOpen()
    const r = this.db.prepare('SELECT * FROM project WHERE id = 1').get() as Row | undefined
    if (!r) throw new AppError('not-a-project')
    return {
      title: r['title'] as string,
      author: r['author'] as string,
      genre: r['genre'] as string,
      kind: r['kind'] as ProjectMeta['kind'],
      synopsis: r['synopsis'] as string,
      wordGoal: (r['word_goal'] as number | null) ?? null,
      language: r['language'] as string,
      createdAt: r['created_at'] as string,
      updatedAt: r['updated_at'] as string
    }
  }

  getStatuses(): ProjectStatus[] {
    this.assertOpen()
    return labels.listStatuses(this.db)
  }

  getTags(): ProjectTag[] {
    this.assertOpen()
    return labels.listTags(this.db)
  }

  getProjectWordCount(): number {
    this.assertOpen()
    const row = this.db
      .prepare('SELECT COALESCE(SUM(word_count), 0) AS total FROM node WHERE trashed_at IS NULL')
      .get() as { total: number }
    return row.total
  }

  /** Vue d'ensemble envoyée à l'interface à l'ouverture. */
  getOpenedProject(): OpenedProject {
    return {
      path: this.dir,
      meta: this.getMeta(),
      statuses: this.getStatuses(),
      tags: this.getTags(),
      nodes: this.listNodes(),
      projectWordCount: this.getProjectWordCount(),
      dailyGoal: this.getDailyGoal(),
      todayWords: this.getTodayWords(),
      recovery: this.recovery
    }
  }

  // ───────────────────────── Objectifs ─────────────────────────

  setProjectWordGoal(goal: number | null): number | null {
    return this.transaction(() => {
      this.db
        .prepare('UPDATE project SET word_goal = ?, updated_at = ? WHERE id = 1')
        .run(goal, this.now().toISOString())
      this.dirtySinceBackup = true
      return goal
    })
  }

  setNodeWordGoal(id: number, goal: number | null): NodeSummary {
    return this.transaction(() => {
      getRow(this.db, id)
      this.db.prepare('UPDATE node SET word_goal = ? WHERE id = ?').run(goal, id)
      this.dirtySinceBackup = true
      return getSummary(this.db, id)
    })
  }

  getDailyGoal(): number | null {
    this.assertOpen()
    const raw = getSetting(this.db, SETTING_DAILY_GOAL)
    const value = raw === null ? NaN : Number(raw)
    return Number.isInteger(value) && value > 0 ? value : null
  }

  setDailyGoal(goal: number | null): number | null {
    return this.transaction(() => {
      if (goal === null)
        this.db.prepare('DELETE FROM setting WHERE key = ?').run(SETTING_DAILY_GOAL)
      else setSetting(this.db, SETTING_DAILY_GOAL, String(goal))
      return goal
    })
  }

  /** Mots nets écrits aujourd'hui (jour local) : ajoutés moins supprimés, jamais négatif. */
  getTodayWords(): number {
    const log = this.getWritingLog(localDay(this.now()))
    return log ? Math.max(0, log.wordsAdded - log.wordsRemoved) : 0
  }

  // ───────────────────────── Plan (nœuds) ─────────────────────────

  listNodes(): NodeSummary[] {
    this.assertOpen()
    return listNodes(this.db)
  }

  getNode(id: number): NodeDetail {
    this.assertOpen()
    const summary = getSummary(this.db, id)
    const extra = this.db.prepare('SELECT notes, content_json FROM node WHERE id = ?').get(id) as {
      notes: string
      content_json: string
    }
    return { ...summary, notes: extra.notes, contentJson: extra.content_json }
  }

  /** Plan complet après une opération de structure. */
  private change(focusId: number | null, contentChanged = false): PlanChange {
    this.dirtySinceBackup = true
    return {
      nodes: listNodes(this.db),
      projectWordCount: this.getProjectWordCount(),
      focusId,
      contentChanged
    }
  }

  createNodeInPlan(input: {
    kind: NodeKind
    parentId: number | null
    title: string
    index?: number
  }): PlanChange {
    return this.transaction(() => this.change(plan.createNode(this.db, this.now(), input)))
  }

  /** Comme `createNodeInPlan`, mais ne retourne que l'élément créé. */
  createNode(input: {
    kind: NodeKind
    parentId: number | null
    title: string
    index?: number
  }): NodeSummary {
    return this.transaction(() => {
      const id = plan.createNode(this.db, this.now(), input)
      this.dirtySinceBackup = true
      return getSummary(this.db, id)
    })
  }

  renameNode(id: number, title: string): NodeSummary {
    return this.transaction(() => {
      getRow(this.db, id)
      const clean = parseNodeTitle(title)
      this.db
        .prepare('UPDATE node SET title = ?, updated_at = ? WHERE id = ?')
        .run(clean, this.now().toISOString(), id)
      this.dirtySinceBackup = true
      return getSummary(this.db, id)
    })
  }

  /** Synopsis, notes, point de vue, lieu, date, statut. */
  updateNodeMeta(id: number, patch: NodeMetaPatch): NodeSummary {
    return this.transaction(() => {
      plan.updateMeta(this.db, this.now(), id, patch)
      this.dirtySinceBackup = true
      return getSummary(this.db, id)
    })
  }

  /** Notes d'un nœud (non incluses dans la liste légère). */
  getNodeNotes(id: number): string {
    this.assertOpen()
    getRow(this.db, id)
    const row = this.db.prepare('SELECT notes FROM node WHERE id = ?').get(id) as { notes: string }
    return row.notes
  }

  setNodeTags(id: number, tagIds: number[]): NodeSummary {
    return this.transaction(() => {
      getRow(this.db, id)
      labels.setNodeTags(this.db, id, tagIds)
      this.dirtySinceBackup = true
      return getSummary(this.db, id)
    })
  }

  moveNode(id: number, parentId: number | null, index: number): PlanChange {
    return this.transaction(() => {
      plan.moveNode(this.db, id, parentId, index)
      return this.change(id)
    })
  }

  duplicateNode(id: number, title: string): PlanChange {
    return this.transaction(() => this.change(plan.duplicateNode(this.db, this.now(), id, title)))
  }

  trashNode(id: number): PlanChange {
    return this.transaction(() => {
      plan.trashNode(this.db, this.now(), id)
      return this.change(null)
    })
  }

  restoreNode(id: number): PlanChange {
    return this.transaction(() => {
      plan.restoreNode(this.db, id)
      return this.change(id)
    })
  }

  /** Suppression définitive d'un élément de la corbeille : sauvegarde d'abord, puis suppression. */
  purgeNode(id: number): PlanChange {
    this.assertOpen()
    getRow(this.db, id)
    this.createBackup('auto')
    return this.transaction(() => {
      plan.purgeNode(this.db, id)
      return this.change(null)
    })
  }

  emptyTrash(): PlanChange {
    this.assertOpen()
    this.createBackup('auto')
    return this.transaction(() => {
      plan.emptyTrash(this.db)
      return this.change(null)
    })
  }

  mergeWithNext(id: number): PlanChange {
    return this.transaction(() => this.change(plan.mergeWithNext(this.db, this.now(), id), true))
  }

  splitScene(input: {
    id: number
    beforeJson: string
    afterJson: string
    title: string
  }): PlanChange {
    return this.transaction(() => this.change(plan.splitScene(this.db, this.now(), input), true))
  }

  getManuscript(): ManuscriptItem[] {
    this.assertOpen()
    return plan.manuscript(this.db)
  }

  // ───────────────────────── Statuts et étiquettes ─────────────────────────

  private statusChange(): StatusChange {
    this.dirtySinceBackup = true
    return { statuses: labels.listStatuses(this.db), nodes: listNodes(this.db) }
  }

  private tagChange(): TagChange {
    this.dirtySinceBackup = true
    return { tags: labels.listTags(this.db), nodes: listNodes(this.db) }
  }

  createStatus(name: string, color: string): StatusChange {
    return this.transaction(() => {
      labels.createStatus(this.db, name, color)
      return this.statusChange()
    })
  }

  updateStatus(id: number, patch: { name?: string; color?: string }): StatusChange {
    return this.transaction(() => {
      labels.updateStatus(this.db, id, patch)
      return this.statusChange()
    })
  }

  deleteStatus(id: number): StatusChange {
    return this.transaction(() => {
      labels.deleteStatus(this.db, id)
      return this.statusChange()
    })
  }

  reorderStatuses(ids: number[]): StatusChange {
    return this.transaction(() => {
      labels.reorderStatuses(this.db, ids)
      return this.statusChange()
    })
  }

  createTag(name: string, color: string): TagChange {
    return this.transaction(() => {
      labels.createTag(this.db, name, color)
      return this.tagChange()
    })
  }

  updateTag(id: number, patch: { name?: string; color?: string }): TagChange {
    return this.transaction(() => {
      labels.updateTag(this.db, id, patch)
      return this.tagChange()
    })
  }

  deleteTag(id: number): TagChange {
    return this.transaction(() => {
      labels.deleteTag(this.db, id)
      return this.tagChange()
    })
  }

  // ───────────────────────── Instantanés ─────────────────────────

  createSnapshot(nodeId: number, label: string): SnapshotInfo {
    return this.transaction(() => {
      const row = getRow(this.db, nodeId)
      if (row.kind !== 'scene') throw new AppError('invalid-hierarchy')
      this.dirtySinceBackup = true
      return snapshots.createSnapshot(this.db, nodeId, label, 'manual', this.now())
    })
  }

  listSnapshots(nodeId: number): SnapshotInfo[] {
    this.assertOpen()
    return snapshots.listSnapshots(this.db, nodeId)
  }

  getSnapshot(id: number): SnapshotDetail {
    this.assertOpen()
    return snapshots.getSnapshot(this.db, id)
  }

  deleteSnapshot(id: number): void {
    this.transaction(() => {
      snapshots.deleteSnapshot(this.db, id)
      this.dirtySinceBackup = true
    })
  }

  /**
   * Remet le texte d'un instantané dans sa scène. Le texte actuel est d'abord conservé dans un
   * nouvel instantané : une restauration ne détruit jamais rien.
   */
  restoreSnapshot(id: number): SaveContentResult {
    return this.transaction(() => {
      const snapshot = snapshots.getSnapshot(this.db, id)
      const now = this.now()
      snapshots.createSnapshot(this.db, snapshot.nodeId, '', 'before-restore', now)
      const written = writeContent(this.db, snapshot.nodeId, snapshot.contentJson, now, false)
      this.dirtySinceBackup = true
      return {
        nodeId: snapshot.nodeId,
        wordCount: written.wordCount,
        charCount: written.charCount,
        projectWordCount: this.getProjectWordCount(),
        todayWords: this.getTodayWords(),
        savedAt: now.toISOString()
      }
    })
  }

  /**
   * Enregistre le contenu d'un nœud : une seule transaction met à jour le document, le texte
   * brut (index plein texte via déclencheurs), les compteurs et le journal d'écriture du jour.
   */
  saveContent(id: number, contentJson: string): SaveContentResult {
    if (!isDocJson(contentJson) || Buffer.byteLength(contentJson, 'utf8') > MAX_CONTENT_BYTES) {
      throw new AppError('invalid-input')
    }
    return this.transaction(() => {
      const stamp = this.now()
      const written = writeContent(this.db, id, contentJson, stamp, true)
      if (written.changed) this.dirtySinceBackup = true
      return {
        nodeId: id,
        wordCount: written.wordCount,
        charCount: written.charCount,
        projectWordCount: this.getProjectWordCount(),
        todayWords: this.getTodayWords(),
        savedAt: stamp.toISOString()
      }
    })
  }

  /** Total écrit un jour donné (ou null s'il n'y a aucune entrée). */
  getWritingLog(day: string): {
    wordsAdded: number
    wordsRemoved: number
    charsAdded: number
    charsRemoved: number
  } | null {
    this.assertOpen()
    const r = this.db.prepare('SELECT * FROM writing_log WHERE day = ?').get(day) as Row | undefined
    if (!r) return null
    return {
      wordsAdded: r['words_added'] as number,
      wordsRemoved: r['words_removed'] as number,
      charsAdded: r['chars_added'] as number,
      charsRemoved: r['chars_removed'] as number
    }
  }

  /** Recherche plein texte minimale (identifiants) ; la recherche avancée viendra en phase 8. */
  searchNodeIds(query: string): number[] {
    this.assertOpen()
    const terms = query
      .split(/\s+/u)
      .map((t) => t.replace(/"/g, '').trim())
      .filter((t) => t.length > 0)
    if (terms.length === 0) return []
    const match = terms.map((t) => `"${t}"*`).join(' ')
    const rows = this.db
      .prepare(
        `SELECT node.id AS id FROM node_fts JOIN node ON node.id = node_fts.rowid
         WHERE node_fts MATCH ? AND node.trashed_at IS NULL ORDER BY rank`
      )
      .all(match) as { id: number }[]
    return rows.map((r) => r.id)
  }

  // ───────────────────────── Correction française ─────────────────────────

  /** La correction est active par défaut ; l'auteur peut la couper pour ce projet. */
  isGrammarEnabled(): boolean {
    this.assertOpen()
    return getSetting(this.db, SETTING_GRAMMAR_ENABLED) !== 'false'
  }

  setGrammarEnabled(enabled: boolean): boolean {
    return this.transaction(() => {
      setSetting(this.db, SETTING_GRAMMAR_ENABLED, enabled ? 'true' : 'false')
      this.dirtySinceBackup = true
      return enabled
    })
  }

  /** Écarts du projet par rapport aux réglages par défaut des catégories de contrôle. */
  getGrammarOptions(): Record<string, boolean> {
    this.assertOpen()
    const raw = getSetting(this.db, SETTING_GRAMMAR_OPTIONS)
    if (raw === null) return {}
    try {
      return sanitizeGrammarOptions(JSON.parse(raw))
    } catch {
      return {} // réglage illisible : on repart des valeurs par défaut
    }
  }

  /** Remplace les écarts (les valeurs égales au défaut et les catégories inconnues sont écartées). */
  setGrammarOptions(options: Record<string, boolean>): Record<string, boolean> {
    return this.transaction(() => {
      const clean = sanitizeGrammarOptions(options)
      setSetting(this.db, SETTING_GRAMMAR_OPTIONS, JSON.stringify(clean))
      this.dirtySinceBackup = true
      return clean
    })
  }

  listDictionaryWords(): DictionaryWord[] {
    this.assertOpen()
    return grammarStore.listWords(this.db)
  }

  addDictionaryWord(word: string, source: 'user' | 'world' = 'user'): DictionaryWord[] {
    return this.transaction(() => {
      grammarStore.addWord(this.db, word, this.now(), source)
      this.dirtySinceBackup = true
      return grammarStore.listWords(this.db)
    })
  }

  removeDictionaryWord(id: number): DictionaryWord[] {
    return this.transaction(() => {
      grammarStore.removeWord(this.db, id)
      this.dirtySinceBackup = true
      return grammarStore.listWords(this.db)
    })
  }

  listIgnoredRules(): IgnoredRule[] {
    this.assertOpen()
    return grammarStore.listIgnoredRules(this.db)
  }

  ignoreGrammarRule(ruleId: string): IgnoredRule[] {
    return this.transaction(() => {
      grammarStore.ignoreRule(this.db, ruleId, this.now())
      this.dirtySinceBackup = true
      return grammarStore.listIgnoredRules(this.db)
    })
  }

  reactivateGrammarRule(ruleId: string): IgnoredRule[] {
    return this.transaction(() => {
      grammarStore.reactivateRule(this.db, ruleId)
      this.dirtySinceBackup = true
      return grammarStore.listIgnoredRules(this.db)
    })
  }

  // ───────────────────────── Sauvegardes ─────────────────────────

  createBackup(reason: BackupReason): BackupInfo {
    this.assertOpen()
    const info = createBackup(this.db, join(this.dir, BACKUPS_DIR), reason, this.now())
    this.dirtySinceBackup = false
    return info
  }

  listBackups(): BackupInfo[] {
    this.assertOpen()
    return listBackups(join(this.dir, BACKUPS_DIR))
  }

  /** Appelée périodiquement : sauvegarde automatique seulement si le projet a changé. */
  autoBackupTick(): BackupInfo | null {
    if (this.closed || !this.dirtySinceBackup) return null
    return this.createBackup('auto')
  }

  // ───────────────────────── Fermeture ─────────────────────────

  /** Fermeture propre : dernière sauvegarde si besoin, marqueur « fermé proprement », checkpoint WAL. */
  close(): void {
    if (this.closed) return
    try {
      if (this.dirtySinceBackup) this.createBackup('auto')
    } catch {
      /* une sauvegarde ratée ne doit pas empêcher la fermeture propre */
    }
    try {
      setSetting(this.db, SETTING_CLEAN, 'true')
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally {
      this.closed = true
      this.db.close()
    }
  }

  get isClosed(): boolean {
    return this.closed
  }
}
