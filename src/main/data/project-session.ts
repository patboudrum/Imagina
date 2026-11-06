import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'
import {
  canBeChildOf,
  type BackupInfo,
  type BackupReason,
  type NewProjectInput,
  type NodeDetail,
  type NodeKind,
  type NodeSummary,
  type OpenedProject,
  type ProjectMeta,
  type ProjectStatus,
  type RecoveryStatus,
  type SaveContentResult
} from '@shared/project'
import { countChars, countWords, docToPlainText, isDocJson } from '@shared/prosemirror-text'
import { parseNodeTitle } from '@shared/validation'
import { createBackup, healthyBackupsNewestFirst, listBackups } from './backups'
import { isIntegrityOk, openDatabase } from './database'
import { getSchemaVersion, LATEST_VERSION, migrate, needsMigration } from './migrations'
import { ASSETS_DIR, BACKUPS_DIR, DB_FILE, uniqueProjectDir } from './project-folder'

const SETTING_CLEAN = 'session.clean'
/** Taille maximale d'un document enregistré (protège contre une entrée aberrante). */
const MAX_CONTENT_BYTES = 20 * 1024 * 1024
/** À l'ouverture, une sauvegarde est faite si la dernière date de plus d'une heure. */
const OPEN_BACKUP_MIN_AGE_MS = 3600 * 1000

export interface SessionOptions {
  /** Horloge injectable (tests). */
  now?: () => Date
}

type Row = Record<string, string | number | bigint | Uint8Array | null>

interface NodeRow extends Row {
  id: number
  parent_id: number | null
  kind: NodeKind
  position: number
  title: string
  status_id: number | null
  word_count: number
  char_count: number
  trashed_at: string | null
  updated_at: string
}

const NODE_SUMMARY_COLUMNS =
  'id, parent_id, kind, position, title, status_id, word_count, char_count, trashed_at, updated_at'

function toSummary(row: NodeRow): NodeSummary {
  return {
    id: row.id,
    parentId: row.parent_id,
    kind: row.kind,
    position: row.position,
    title: row.title,
    statusId: row.status_id,
    wordCount: row.word_count,
    charCount: row.char_count,
    trashed: row.trashed_at !== null,
    updatedAt: row.updated_at
  }
}

/** Jour local au format AAAA-MM-JJ (le journal d'écriture suit le jour de l'auteur). */
export function localDay(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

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
    const rows = this.db
      .prepare('SELECT id, name, color, position FROM status ORDER BY position, id')
      .all() as unknown as ProjectStatus[]
    return rows.map((r) => ({ id: r.id, name: r.name, color: r.color, position: r.position }))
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
      nodes: this.listNodes(),
      projectWordCount: this.getProjectWordCount(),
      recovery: this.recovery
    }
  }

  // ───────────────────────── Plan (nœuds) ─────────────────────────

  listNodes(): NodeSummary[] {
    this.assertOpen()
    const rows = this.db
      .prepare(
        `SELECT ${NODE_SUMMARY_COLUMNS} FROM node ORDER BY COALESCE(parent_id, 0), position, id`
      )
      .all() as unknown as NodeRow[]
    return rows.map(toSummary)
  }

  private getNodeRow(id: number): NodeRow {
    const row = this.db.prepare(`SELECT ${NODE_SUMMARY_COLUMNS} FROM node WHERE id = ?`).get(id) as
      NodeRow | undefined
    if (!row) throw new AppError('node-not-found')
    return row
  }

  getNode(id: number): NodeDetail {
    this.assertOpen()
    const summary = toSummary(this.getNodeRow(id))
    const extra = this.db
      .prepare('SELECT synopsis, notes, content_json FROM node WHERE id = ?')
      .get(id) as { synopsis: string; notes: string; content_json: string }
    return {
      ...summary,
      synopsis: extra.synopsis,
      notes: extra.notes,
      contentJson: extra.content_json
    }
  }

  createNode(input: { kind: NodeKind; parentId: number | null; title: string }): NodeSummary {
    return this.transaction(() => {
      let parentKind: NodeKind | null = null
      if (input.parentId !== null) {
        const parent = this.getNodeRow(input.parentId)
        if (parent.trashed_at !== null) throw new AppError('invalid-hierarchy')
        parentKind = parent.kind
      }
      if (!canBeChildOf(input.kind, parentKind)) throw new AppError('invalid-hierarchy')

      const title = parseNodeTitle(input.title)
      const last = this.db
        .prepare('SELECT COALESCE(MAX(position), -1) AS p FROM node WHERE parent_id IS ?')
        .get(input.parentId) as { p: number }
      const stamp = this.now().toISOString()
      const res = this.db
        .prepare(
          `INSERT INTO node (parent_id, kind, position, title, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(input.parentId, input.kind, last.p + 1, title, stamp, stamp)
      this.dirtySinceBackup = true
      return toSummary(this.getNodeRow(Number(res.lastInsertRowid)))
    })
  }

  renameNode(id: number, title: string): NodeSummary {
    return this.transaction(() => {
      this.getNodeRow(id)
      const clean = parseNodeTitle(title)
      this.db
        .prepare('UPDATE node SET title = ?, updated_at = ? WHERE id = ?')
        .run(clean, this.now().toISOString(), id)
      this.dirtySinceBackup = true
      return toSummary(this.getNodeRow(id))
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
    const text = docToPlainText(contentJson)
    const words = countWords(text)
    const chars = countChars(text)

    return this.transaction(() => {
      const old = this.db
        .prepare('SELECT content_json, word_count, char_count FROM node WHERE id = ?')
        .get(id) as { content_json: string; word_count: number; char_count: number } | undefined
      if (!old) throw new AppError('node-not-found')

      const stamp = this.now()
      if (old.content_json !== contentJson) {
        this.db
          .prepare(
            `UPDATE node SET content_json = ?, content_text = ?, word_count = ?, char_count = ?,
               updated_at = ? WHERE id = ?`
          )
          .run(contentJson, text, words, chars, stamp.toISOString(), id)

        const dw = words - old.word_count
        const dc = chars - old.char_count
        this.db
          .prepare(
            `INSERT INTO writing_log (day, words_added, words_removed, chars_added, chars_removed, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(day) DO UPDATE SET
               words_added = words_added + excluded.words_added,
               words_removed = words_removed + excluded.words_removed,
               chars_added = chars_added + excluded.chars_added,
               chars_removed = chars_removed + excluded.chars_removed,
               updated_at = excluded.updated_at`
          )
          .run(
            localDay(stamp),
            Math.max(dw, 0),
            Math.max(-dw, 0),
            Math.max(dc, 0),
            Math.max(-dc, 0),
            stamp.toISOString()
          )
        this.dirtySinceBackup = true
      }

      return {
        nodeId: id,
        wordCount: words,
        charCount: chars,
        projectWordCount: this.getProjectWordCount(),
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
