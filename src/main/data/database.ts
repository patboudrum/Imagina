import { DatabaseSync } from 'node:sqlite'
import type { IntegrityReport } from '@shared/app-settings'

/** Ouvre une base SQLite avec les réglages de robustesse d'IMAGINA. */
export function openDatabase(filePath: string, options: { readOnly?: boolean } = {}): DatabaseSync {
  const db = new DatabaseSync(filePath, { readOnly: options.readOnly ?? false })
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    db.exec('PRAGMA foreign_keys = ON')
    if (!options.readOnly) {
      // WAL : écritures atomiques et reprise automatique après un arrêt brutal.
      db.exec('PRAGMA journal_mode = WAL')
      // FULL : chaque transaction validée est écrite sur disque (aucune perte même en cas de coupure).
      db.exec('PRAGMA synchronous = FULL')
    }
  } catch (error) {
    // Fichier illisible : on libère le handle, sinon Windows interdit ensuite de le renommer
    // (restauration depuis une sauvegarde) ou de le supprimer.
    try {
      db.close()
    } catch {
      /* rien à faire */
    }
    throw error
  }
  return db
}

/** Vérification d'intégrité complète ; retourne vrai si la base est saine. */
export function isIntegrityOk(db: DatabaseSync): boolean {
  try {
    const rows = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
    return rows.length === 1 && rows[0]?.integrity_check === 'ok'
  } catch {
    return false
  }
}

/** Ouvre un fichier uniquement pour le vérifier ; faux s'il est illisible ou corrompu. */
export function isDatabaseFileHealthy(filePath: string): boolean {
  let db: DatabaseSync | null = null
  try {
    db = new DatabaseSync(filePath, { readOnly: true })
    return isIntegrityOk(db)
  } catch {
    return false
  } finally {
    try {
      db?.close()
    } catch {
      /* rien à faire */
    }
  }
}

/** Rapport détaillé : intégrité des pages SQLite et des clés étrangères (20 messages au plus). */
export function checkIntegrity(db: DatabaseSync, now: Date = new Date()): IntegrityReport {
  const problems: string[] = []
  try {
    const rows = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
    for (const row of rows) {
      if (row.integrity_check !== 'ok') problems.push(row.integrity_check)
    }
    const orphans = db.prepare('PRAGMA foreign_key_check').all() as {
      table: string
      parent: string
    }[]
    for (const o of orphans) problems.push(`clé étrangère : ${o.table} → ${o.parent}`)
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error))
  }
  return {
    ok: problems.length === 0,
    problems: problems.slice(0, 20),
    checkedAt: now.toISOString()
  }
}
