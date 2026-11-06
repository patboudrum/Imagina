import { DatabaseSync } from 'node:sqlite'

/** Ouvre une base SQLite avec les réglages de robustesse d'IMAGINA. */
export function openDatabase(filePath: string, options: { readOnly?: boolean } = {}): DatabaseSync {
  const db = new DatabaseSync(filePath, { readOnly: options.readOnly ?? false })
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA foreign_keys = ON')
  if (!options.readOnly) {
    // WAL : écritures atomiques et reprise automatique après un arrêt brutal.
    db.exec('PRAGMA journal_mode = WAL')
    // FULL : chaque transaction validée est écrite sur disque (aucune perte même en cas de coupure).
    db.exec('PRAGMA synchronous = FULL')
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
