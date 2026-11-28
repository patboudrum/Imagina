import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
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
import type { IntegrityReport } from '@shared/app-settings'
import type {
  ReplaceBatch,
  ReplaceOutcome,
  ReplaceRequest,
  SavedSearch,
  SearchQuery,
  SearchResults,
  UndoOutcome
} from '@shared/search'
import { sanitizeGrammarOptions, type DictionaryWord, type IgnoredRule } from '@shared/grammar'
import { isDocJson } from '@shared/prosemirror-text'
import { parseNodeTitle } from '@shared/validation'
import {
  cleanFileName,
  RESEARCH_LIMITS,
  titleFromFileName,
  type ResearchChange,
  type ResearchCreateInput,
  type ResearchDetail,
  type ResearchFileData,
  type ResearchImportFile,
  type ResearchImportResult,
  type ResearchItemSummary,
  type ResearchLinkKind,
  type ResearchPatch,
  type ResearchPreview
} from '@shared/research'
import type {
  CategoryPatch,
  EntityDetail,
  EntityPatch,
  EntitySummary,
  Occurrence,
  SceneEntity,
  WorldChange
} from '@shared/world'
import { isDay, type StatsOverview, type TextScope, type TextStats } from '@shared/stats'
import { analyzeText } from '@shared/text-stats'
import {
  createBackup,
  DEFAULT_RETENTION,
  healthyBackupsNewestFirst,
  listBackups,
  type RetentionPolicy
} from './backups'
import { checkIntegrity, isIntegrityOk, openDatabase } from './database'
import * as grammarStore from './grammar-store'
import * as labels from './labels'
import { getSchemaVersion, LATEST_VERSION, migrate, needsMigration } from './migrations'
import { getRow, getSummary, listNodes, localDay, writeContent } from './node-store'
import * as plan from './plan-ops'
import * as snapshots from './snapshots'
import * as statsStore from './stats-store'
import * as research from './research-store'
import {
  classifyFile,
  discardAsset,
  purgeExpiredAssets,
  readSourceFile,
  removeStoredFile,
  resolveAssetPath,
  storeFile
} from './research-files'
import { readDocxPreview, readTextPreview } from './research-preview'
import { ensureResearchIndex, indexResearchItem } from './research-text'
import { runGuarded } from './search-guard'
import * as searchStore from './search-store'
import * as exportStore from './export-store'
import { insertImported, type ImportedNode } from './import-store'
import type { ExportSource } from '../export/model'
import type { CoverImage } from '../export/image'
import type { ExportTemplate, TemplateOptions } from '@shared/export'
import * as world from './world-store'
import { importImage, readImageDataUrl, removeImage } from './world-images'
import { ASSETS_DIR, BACKUPS_DIR, DB_FILE, uniqueProjectDir } from './project-folder'

const SETTING_CLEAN = 'session.clean'
const SETTING_DAILY_GOAL = 'goal.daily'
const SETTING_DEADLINE = 'goal.deadline'
const SETTING_GRAMMAR_ENABLED = 'grammar.enabled'
const SETTING_GRAMMAR_OPTIONS = 'grammar.options'
const SETTING_AI_ENABLED = 'ai.enabled'
/** Taille maximale d'un document enregistré (protège contre une entrée aberrante). */
const MAX_CONTENT_BYTES = 20 * 1024 * 1024
/** À l'ouverture, une sauvegarde est faite si la dernière date de plus d'une heure. */
const OPEN_BACKUP_MIN_AGE_MS = 3600 * 1000
/** Fichiers lus en mémoire à la fois lors d'un import par boîte de dialogue. */
const IMPORT_CHUNK = 4

/** Résultat d'une opération du Monde ; `dictionaryChanged` : le correcteur doit relire le dictionnaire. */
export interface WorldOutcome<T> {
  value: T
  dictionaryChanged: boolean
}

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
  private retention: RetentionPolicy = DEFAULT_RETENTION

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
    try {
      purgeExpiredAssets(dir, now(), RESEARCH_LIMITS.assetGraceDays)
    } catch {
      /* le nettoyage des vieux fichiers n'est jamais une raison de refuser d'ouvrir */
    }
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

  // ───────────────────────── Statistiques ─────────────────────────

  /** Date limite du projet (AAAA-MM-JJ) ; null si aucune ou illisible. */
  getDeadline(): string | null {
    this.assertOpen()
    const raw = getSetting(this.db, SETTING_DEADLINE)
    return raw !== null && isDay(raw) ? raw : null
  }

  setDeadline(day: string | null): string | null {
    return this.transaction(() => {
      if (day === null) this.db.prepare('DELETE FROM setting WHERE key = ?').run(SETTING_DEADLINE)
      else setSetting(this.db, SETTING_DEADLINE, day)
      this.dirtySinceBackup = true
      return day
    })
  }

  /** Journal d'écriture, séances et objectifs : de quoi dessiner tous les graphiques. */
  getStatsOverview(): StatsOverview {
    this.assertOpen()
    return {
      today: localDay(this.now()),
      days: statsStore.listDailyEntries(this.db),
      sessions: statsStore.listSessions(this.db),
      deadline: this.getDeadline(),
      wordGoal: this.getMeta().wordGoal,
      dailyGoal: this.getDailyGoal(),
      projectWords: this.getProjectWordCount()
    }
  }

  /** Analyse du texte enregistré (manuscrit entier, ou un élément et ce qu'il contient). */
  getTextStats(scope: TextScope): TextStats {
    this.assertOpen()
    return analyzeText(statsStore.textsOfScope(this.db, scope))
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
    return this.transaction(() => {
      const copyId = plan.duplicateNode(this.db, this.now(), id, title)
      world.refreshSubtreeMentions(this.db, copyId)
      return this.change(copyId)
    })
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

  /**
   * Ajoute un manuscrit importé (parties, chapitres, scènes) à la fin du plan, ou à la fin d'une
   * partie. Rien d'existant n'est modifié ; une copie de sécurité est faite d'abord, puis tout
   * est inséré dans une seule transaction (tout ou rien).
   */
  importManuscript(roots: readonly ImportedNode[], parentId: number | null): PlanChange {
    this.assertOpen()
    this.createBackup('auto')
    return this.transaction(() => this.change(insertImported(this.db, this.now(), roots, parentId)))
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

  // ───────────────────────── IA optionnelle ─────────────────────────

  /** Autorisée par défaut dans un projet (si l'IA est activée globalement) ; l'auteur peut la couper pour ce projet. */
  isAiEnabled(): boolean {
    this.assertOpen()
    return getSetting(this.db, SETTING_AI_ENABLED) !== 'false'
  }

  setAiEnabled(enabled: boolean): boolean {
    return this.transaction(() => {
      setSetting(this.db, SETTING_AI_ENABLED, enabled ? 'true' : 'false')
      this.dirtySinceBackup = true
      return enabled
    })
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

  // ───────────────────────── Monde ─────────────────────────

  /** État complet du Monde (catégories, fiches sans leur contenu, relations). */
  private worldChange(focusId: number | null): WorldChange {
    this.dirtySinceBackup = true
    return { ...world.getSnapshot(this.db), focusId }
  }

  /** Une opération qui peut changer les noms : le dictionnaire du projet est réaligné. */
  private worldOperation<T>(fn: () => T): WorldOutcome<T> {
    return this.transaction(() => {
      const value = fn()
      const dictionaryChanged = world.syncWorldDictionary(this.db, this.now())
      return { value, dictionaryChanged }
    })
  }

  getWorld(): WorldChange {
    this.assertOpen()
    return { ...world.getSnapshot(this.db), focusId: null }
  }

  getEntity(id: number): EntityDetail {
    this.assertOpen()
    return world.getEntityDetail(this.db, id)
  }

  createWorldCategory(name: string, singular: string, color: string): WorldChange {
    return this.transaction(() =>
      this.worldChange(world.createCategory(this.db, name, singular, color))
    )
  }

  updateWorldCategory(id: number, patch: CategoryPatch): WorldChange {
    this.assertOpen()
    // Retirer une question qui a des réponses les emporte : sauvegarde d'abord.
    if (patch.questions) {
      const removed = world.removedQuestionIds(this.db, id, patch.questions)
      if (world.countAnswers(this.db, id, removed) > 0) this.createBackup('auto')
    }
    return this.transaction(() => {
      world.updateCategory(this.db, id, patch)
      return this.worldChange(null)
    })
  }

  deleteWorldCategory(id: number): WorldChange {
    return this.transaction(() => {
      world.deleteCategory(this.db, id)
      return this.worldChange(null)
    })
  }

  createEntity(input: {
    categoryId: number
    name: string
    parentId: number | null
  }): WorldOutcome<WorldChange> {
    return this.worldOperation(() =>
      this.worldChange(world.createEntity(this.db, this.now(), input))
    )
  }

  updateEntity(id: number, patch: EntityPatch): WorldOutcome<EntitySummary> {
    this.assertOpen()
    return this.transaction(() => {
      const update = world.updateEntity(this.db, this.now(), id, patch)
      this.dirtySinceBackup = true
      const dictionaryChanged = update.identityChanged
        ? world.syncWorldDictionary(this.db, this.now())
        : false
      // Le décompte de scènes a pu changer (nouveau nom) : on relit le résumé.
      return {
        value: update.identityChanged ? world.getEntitySummary(this.db, id) : update.summary,
        dictionaryChanged
      }
    })
  }

  trashEntity(id: number): WorldOutcome<WorldChange> {
    return this.worldOperation(() => {
      world.trashEntity(this.db, this.now(), id)
      return this.worldChange(null)
    })
  }

  restoreEntity(id: number): WorldOutcome<WorldChange> {
    return this.worldOperation(() => {
      world.restoreEntity(this.db, id)
      return this.worldChange(id)
    })
  }

  /** Suppression définitive d'une fiche de la corbeille : sauvegarde d'abord. */
  purgeEntity(id: number): WorldOutcome<WorldChange> {
    this.assertOpen()
    world.getEntitySummary(this.db, id)
    this.createBackup('auto')
    const outcome = this.worldOperation(() => {
      const image = world.purgeEntity(this.db, id)
      return { change: this.worldChange(null), image }
    })
    removeImage(this.dir, outcome.value.image)
    return { value: outcome.value.change, dictionaryChanged: outcome.dictionaryChanged }
  }

  emptyEntityTrash(): WorldOutcome<WorldChange> {
    this.assertOpen()
    const ids = world.trashedEntityIds(this.db)
    if (ids.length > 0) this.createBackup('auto')
    const outcome = this.worldOperation(() => {
      const images = ids.map((id) => world.purgeEntity(this.db, id))
      return { change: this.worldChange(null), images }
    })
    for (const image of outcome.value.images) removeImage(this.dir, image)
    return { value: outcome.value.change, dictionaryChanged: outcome.dictionaryChanged }
  }

  addEntityRelation(fromId: number, toId: number, label: string): WorldChange {
    return this.transaction(() => {
      world.addRelation(this.db, fromId, toId, label)
      return this.worldChange(null)
    })
  }

  updateEntityRelation(id: number, label: string): WorldChange {
    return this.transaction(() => {
      world.updateRelation(this.db, id, label)
      return this.worldChange(null)
    })
  }

  removeEntityRelation(id: number): WorldChange {
    return this.transaction(() => {
      world.removeRelation(this.db, id)
      return this.worldChange(null)
    })
  }

  getEntityOccurrences(entityId: number): Occurrence[] {
    this.assertOpen()
    return world.listOccurrences(this.db, entityId)
  }

  getSceneEntities(nodeId: number): SceneEntity[] {
    this.assertOpen()
    return world.listSceneEntities(this.db, nodeId)
  }

  setScenePresence(nodeId: number, entityId: number, present: boolean): SceneEntity[] {
    return this.transaction(() => {
      world.setScenePresence(this.db, nodeId, entityId, present)
      this.dirtySinceBackup = true
      return world.listSceneEntities(this.db, nodeId)
    })
  }

  /** Copie l'image choisie dans le projet ; l'ancienne image est effacée une fois la nouvelle en place. */
  setEntityImage(id: number, sourcePath: string): EntitySummary {
    this.assertOpen()
    world.getEntitySummary(this.db, id)
    const file = importImage(this.dir, id, sourcePath, this.now().getTime())
    try {
      const previous = this.transaction(() => {
        const old = world.getEntityImage(this.db, id)
        world.setEntityImage(this.db, id, file, this.now())
        this.dirtySinceBackup = true
        return old
      })
      if (previous !== file) removeImage(this.dir, previous)
    } catch (error) {
      removeImage(this.dir, file) // la base n'a pas changé : pas de fichier orphelin
      throw error
    }
    return world.getEntitySummary(this.db, id)
  }

  clearEntityImage(id: number): EntitySummary {
    this.assertOpen()
    const previous = this.transaction(() => {
      const old = world.getEntityImage(this.db, id)
      world.setEntityImage(this.db, id, null, this.now())
      this.dirtySinceBackup = true
      return old
    })
    removeImage(this.dir, previous)
    return world.getEntitySummary(this.db, id)
  }

  /** Image de la fiche en URL `data:` (null sans image ou fichier absent). */
  getEntityImageUrl(id: number): string | null {
    this.assertOpen()
    return readImageDataUrl(this.dir, world.getEntityImage(this.db, id))
  }

  // ───────────────────────── Recherche (documentation) ─────────────────────────

  /** État complet de la Recherche (dossiers, documents sans leur texte, liens). */
  private researchChange(focusId: number | null): ResearchChange {
    this.dirtySinceBackup = true
    return { ...research.getSnapshot(this.db), focusId }
  }

  getResearch(): ResearchChange {
    this.assertOpen()
    return { ...research.getSnapshot(this.db), focusId: null }
  }

  getResearchDetail(id: number): ResearchDetail {
    this.assertOpen()
    return research.getItemDetail(this.db, id)
  }

  createResearchFolder(name: string): ResearchChange {
    return this.transaction(() => {
      research.createFolder(this.db, name)
      return this.researchChange(null)
    })
  }

  renameResearchFolder(id: number, name: string): ResearchChange {
    return this.transaction(() => {
      research.renameFolder(this.db, id, name)
      return this.researchChange(null)
    })
  }

  deleteResearchFolder(id: number): ResearchChange {
    return this.transaction(() => {
      research.deleteFolder(this.db, id)
      return this.researchChange(null)
    })
  }

  createResearchItem(input: ResearchCreateInput): ResearchChange {
    return this.transaction(() =>
      this.researchChange(research.createWrittenItem(this.db, this.now(), input))
    )
  }

  /** Seuls les champs fournis changent ; texte conservé tel que saisi. */
  updateResearchItem(id: number, patch: ResearchPatch): ResearchItemSummary {
    return this.transaction(() => {
      research.updateItem(this.db, this.now(), id, patch)
      this.dirtySinceBackup = true
      return research.getItemSummary(this.db, id)
    })
  }

  setResearchTags(id: number, tagIds: readonly number[]): ResearchItemSummary {
    return this.transaction(() => {
      research.setItemTags(this.db, id, tagIds)
      this.dirtySinceBackup = true
      return research.getItemSummary(this.db, id)
    })
  }

  /**
   * Importe des fichiers (contenu en mémoire) : chaque fichier est copié dans le projet puis
   * enregistré dans sa propre transaction ; un fichier refusé n'empêche pas les suivants.
   */
  importResearchFiles(
    files: readonly ResearchImportFile[],
    folderId: number | null
  ): ResearchImportResult {
    this.assertOpen()
    if (folderId !== null) {
      this.transaction(() => {
        if (!this.db.prepare('SELECT 1 AS x FROM research_folder WHERE id = ?').get(folderId)) {
          throw new AppError('folder-not-found')
        }
      })
    }
    let imported = 0
    let failed = 0
    let focusId: number | null = null
    for (const file of files) {
      try {
        const name = cleanFileName(file.name)
        if (name === '') throw new AppError('invalid-input')
        const type = classifyFile(name, file.data)
        const stored = storeFile(this.dir, file.data, type.ext)
        try {
          focusId = this.transaction(() =>
            research.createFileItem(this.db, this.now(), {
              kind: type.kind,
              title: titleFromFileName(name),
              folderId,
              file: {
                path: stored.path,
                name,
                mime: type.mime,
                size: stored.size,
                sha256: stored.sha256
              }
            })
          )
          imported++
          // Le contenu des fichiers texte et Word devient cherchable (non fatal en cas d'échec).
          if (focusId !== null) indexResearchItem(this.db, this.dir, focusId)
        } catch (error) {
          removeStoredFile(this.dir, stored.path) // la base n'a pas changé : pas d'orphelin
          throw error
        }
      } catch (error) {
        // Capacité atteinte ou projet fermé : inutile d'insister avec les fichiers suivants.
        if (
          error instanceof AppError &&
          (error.code === 'limit-reached' || error.code === 'no-project')
        ) {
          throw error
        }
        failed++
      }
    }
    return { change: this.researchChange(focusId), imported, failed }
  }

  /**
   * Importe des fichiers choisis dans une boîte de dialogue native (chemins fournis par le
   * processus principal). Lus par petits lots pour ne pas garder des centaines de Mo en mémoire.
   */
  importResearchPaths(paths: readonly string[], folderId: number | null): ResearchImportResult {
    this.assertOpen()
    let imported = 0
    let failed = 0
    let focusId: number | null = null
    for (let i = 0; i < paths.length; i += IMPORT_CHUNK) {
      const files: ResearchImportFile[] = []
      for (const path of paths.slice(i, i + IMPORT_CHUNK)) {
        try {
          files.push({ name: cleanFileName(path), data: readSourceFile(path) })
        } catch {
          failed++
        }
      }
      if (files.length === 0) continue
      const result = this.importResearchFiles(files, folderId)
      imported += result.imported
      failed += result.failed
      focusId = result.change.focusId ?? focusId
    }
    return { change: this.researchChange(focusId), imported, failed }
  }

  trashResearchItem(id: number): ResearchChange {
    return this.transaction(() => {
      research.trashItem(this.db, this.now(), id)
      return this.researchChange(null)
    })
  }

  restoreResearchItem(id: number): ResearchChange {
    return this.transaction(() => {
      research.restoreItem(this.db, id)
      return this.researchChange(id)
    })
  }

  /** Suppression définitive (corbeille uniquement) : sauvegarde d'abord ; le fichier est mis de côté. */
  purgeResearchItem(id: number): ResearchChange {
    this.assertOpen()
    research.getItemSummary(this.db, id)
    this.createBackup('auto')
    const path = this.transaction(() => research.purgeItem(this.db, id))
    if (path !== null) discardAsset(this.dir, path, this.now())
    return this.researchChange(null)
  }

  emptyResearchTrash(): ResearchChange {
    this.assertOpen()
    const ids = research.trashedItemIds(this.db)
    if (ids.length > 0) this.createBackup('auto')
    const paths = this.transaction(() => ids.map((id) => research.purgeItem(this.db, id)))
    for (const path of paths) if (path !== null) discardAsset(this.dir, path, this.now())
    return this.researchChange(null)
  }

  addResearchLink(itemId: number, kind: ResearchLinkKind, targetId: number): ResearchChange {
    return this.transaction(() => {
      research.addLink(this.db, itemId, kind, targetId)
      return this.researchChange(null)
    })
  }

  removeResearchLink(itemId: number, kind: ResearchLinkKind, targetId: number): ResearchChange {
    return this.transaction(() => {
      research.removeLink(this.db, itemId, kind, targetId)
      return this.researchChange(null)
    })
  }

  /** Contenu du fichier d'un document (image, PDF…) ; `io-error` si le fichier a disparu. */
  getResearchFile(id: number): ResearchFileData {
    this.assertOpen()
    const file = research.getItemFile(this.db, id)
    if (!file) throw new AppError('invalid-input')
    const full = resolveAssetPath(this.dir, file.path)
    if (!full) throw new AppError('io-error')
    try {
      return { kind: file.kind, mime: file.mime, name: file.name, data: readFileSync(full) }
    } catch {
      throw new AppError('io-error')
    }
  }

  /** Aperçu d'un fichier texte, Markdown ou DOCX. */
  getResearchPreview(id: number): ResearchPreview {
    this.assertOpen()
    const file = research.getItemFile(this.db, id)
    if (!file) throw new AppError('invalid-input')
    const full = resolveAssetPath(this.dir, file.path)
    if (!full) throw new AppError('io-error')
    try {
      if (file.kind === 'text') return { type: 'text', ...readTextPreview(full, file.name) }
      if (file.kind === 'docx') return { type: 'docx', ...readDocxPreview(readFileSync(full)) }
    } catch {
      throw new AppError('io-error')
    }
    throw new AppError('invalid-input')
  }

  /** Chemin du fichier d'un document sur le disque (pour l'afficher dans le gestionnaire de fichiers). */
  getResearchFilePath(id: number): string {
    this.assertOpen()
    const file = research.getItemFile(this.db, id)
    const full = file ? resolveAssetPath(this.dir, file.path) : null
    if (!full) throw new AppError('io-error')
    return full
  }

  /** Adresse enregistrée d'un document (pour l'ouvrir dans le navigateur du système). */
  getResearchUrl(id: number): string {
    this.assertOpen()
    const row = this.db.prepare('SELECT url FROM research_item WHERE id = ?').get(id) as
      { url: string } | undefined
    if (!row) throw new AppError('research-not-found')
    return row.url
  }

  // ───────────────────────── Recherche avancée (phase 8) ─────────────────────────

  /**
   * Recherche rapide par préfixe de mots dans l'index plein texte FTS5 (`node_fts`), du plus
   * pertinent au moins pertinent. La recherche avancée (`search`) ne s'en sert pas : elle doit
   * offrir des règles exactes (expressions régulières, mot entier, accents) que FTS5 n'a pas.
   * Ce chemin sert aussi de contrôle que l'index reste synchronisé avec les nœuds.
   */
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

  /**
   * Recherche dans le projet. `replacement` ajoute l'aperçu du texte de remplacement à chaque
   * occurrence. Exécutée avec un délai : une expression régulière catastrophique est interrompue.
   */
  search(query: SearchQuery, replacement: string | null = null): SearchResults {
    this.assertOpen()
    if (query.sources.includes('research')) {
      this.transaction(() => ensureResearchIndex(this.db, this.dir))
    }
    return runGuarded(() => searchStore.runSearch(this.db, query, replacement))
  }

  /**
   * Remplacement dans le plan et le texte des scènes, seulement pour les éléments que l'aperçu
   * a montrés et qui n'ont pas changé depuis. Sauvegarde `auto` d'abord ; l'état d'avant est
   * conservé pour pouvoir annuler (`undoReplace`).
   */
  replaceAll(request: ReplaceRequest): ReplaceOutcome {
    this.assertOpen()
    const plan = runGuarded(() => searchStore.planReplacement(this.db, request))
    if (plan.changes.length === 0) {
      return {
        batchId: null,
        hits: 0,
        nodes: 0,
        stale: plan.stale,
        change: this.change(null)
      }
    }
    this.createBackup('auto')
    const batchId = this.transaction(() =>
      searchStore.applyReplacement(this.db, plan, request, this.now())
    )
    return {
      batchId,
      hits: plan.hits,
      nodes: plan.changes.length,
      stale: plan.stale,
      change: this.change(null, true)
    }
  }

  listReplaceBatches(): ReplaceBatch[] {
    this.assertOpen()
    return searchStore.listReplaceBatches(this.db)
  }

  undoReplace(batchId: number): UndoOutcome {
    this.assertOpen()
    const { restored, skipped } = this.transaction(() =>
      searchStore.undoReplacement(this.db, batchId, this.now())
    )
    return { restored, skipped, change: this.change(null, true) }
  }

  listSavedSearches(): SavedSearch[] {
    this.assertOpen()
    return searchStore.listSavedSearches(this.db)
  }

  createSavedSearch(name: string, query: SearchQuery): SavedSearch[] {
    return this.transaction(() => {
      searchStore.createSavedSearch(this.db, name, query, this.now())
      this.dirtySinceBackup = true
      return searchStore.listSavedSearches(this.db)
    })
  }

  updateSavedSearch(id: number, patch: { name?: string; query?: SearchQuery }): SavedSearch[] {
    return this.transaction(() => {
      searchStore.updateSavedSearch(this.db, id, patch)
      this.dirtySinceBackup = true
      return searchStore.listSavedSearches(this.db)
    })
  }

  deleteSavedSearch(id: number): SavedSearch[] {
    return this.transaction(() => {
      searchStore.deleteSavedSearch(this.db, id)
      this.dirtySinceBackup = true
      return searchStore.listSavedSearches(this.db)
    })
  }

  // ───────────────────────── Export ─────────────────────────

  /** Manuscrit et plan, texte compris, pour composer un export (lecture seule). */
  getExportSource(): ExportSource {
    this.assertOpen()
    return exportStore.loadExportSource(this.db)
  }

  listExportTemplates(): ExportTemplate[] {
    this.assertOpen()
    return exportStore.listUserTemplates(this.db)
  }

  saveExportTemplate(name: string, options: TemplateOptions): ExportTemplate[] {
    return this.transaction(() => {
      exportStore.saveUserTemplate(this.db, name, options, this.now())
      this.dirtySinceBackup = true
      return exportStore.listUserTemplates(this.db)
    })
  }

  deleteExportTemplate(id: number): ExportTemplate[] {
    return this.transaction(() => {
      exportStore.deleteUserTemplate(this.db, id)
      this.dirtySinceBackup = true
      return exportStore.listUserTemplates(this.db)
    })
  }

  getExportCover(): CoverImage | null {
    this.assertOpen()
    return exportStore.readCover(this.dir)
  }

  setExportCover(sourcePath: string): CoverImage {
    this.assertOpen()
    return exportStore.importCover(this.dir, sourcePath)
  }

  clearExportCover(): void {
    this.assertOpen()
    exportStore.removeCover(this.dir)
  }

  /** Archive ZIP complète (base cohérente + fichiers du projet) écrite à `targetPath`. */
  createArchive(targetPath: string): { files: number; bytes: number } {
    this.assertOpen()
    const title = this.getMeta().title
    return exportStore.createProjectArchive(this.db, this.dir, title, targetPath)
  }

  // ───────────────────────── Sauvegardes ─────────────────────────

  createBackup(reason: BackupReason): BackupInfo {
    this.assertOpen()
    const info = createBackup(
      this.db,
      join(this.dir, BACKUPS_DIR),
      reason,
      this.now(),
      this.retention
    )
    this.dirtySinceBackup = false
    return info
  }

  /**
   * Politique de conservation des sauvegardes automatiques (réglable dans les Paramètres).
   * Appliquée à la prochaine sauvegarde : changer un réglage n'efface jamais rien sur-le-champ.
   */
  setBackupRetention(policy: RetentionPolicy): void {
    this.retention = policy
  }

  /** Dossier des sauvegardes (créé au besoin). */
  backupsDir(): string {
    const dir = join(this.dir, BACKUPS_DIR)
    mkdirSync(dir, { recursive: true })
    return dir
  }

  /** Vérifie la base ouverte (pages SQLite et clés étrangères) sans rien modifier. */
  checkIntegrity(): IntegrityReport {
    this.assertOpen()
    return checkIntegrity(this.db, this.now())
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
