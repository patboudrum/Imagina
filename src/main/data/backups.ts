import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { BackupInfo, BackupReason } from '@shared/project'
import { isDatabaseFileHealthy } from './database'

const NAME_RE =
  /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(auto|manual|open|pre-migration)(?:-\d+)?\.db$/

/** Politique de rétention (voir ADR-007). */
export const RETENTION = {
  manual: 20,
  preMigration: 5,
  autoRecent: 10,
  autoDailyDays: 14
} as const

export interface BackupEntry {
  fileName: string
  reason: BackupReason
  createdAt: Date
}

function pad(n: number, size = 2): string {
  return String(n).padStart(size, '0')
}

export function backupFileName(reason: BackupReason, date: Date, attempt = 0): string {
  const stamp =
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  return `${stamp}-${reason}${attempt > 0 ? `-${attempt + 1}` : ''}.db`
}

/** Analyse un nom de fichier de sauvegarde ; null s'il ne nous appartient pas. */
export function parseBackupName(fileName: string): BackupEntry | null {
  const m = NAME_RE.exec(fileName)
  if (!m) return null
  const [, y, mo, d, h, mi, s, reason] = m
  const createdAt = new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!))
  return { fileName, reason: reason as BackupReason, createdAt }
}

const byNewest = (a: BackupEntry, b: BackupEntry): number =>
  b.createdAt.getTime() - a.createdAt.getTime() || b.fileName.localeCompare(a.fileName)

/**
 * Sélectionne les sauvegardes à supprimer :
 * - manuelles : les 20 plus récentes ;
 * - avant migration : les 5 plus récentes ;
 * - automatiques / à l'ouverture : les 10 plus récentes + la plus récente de chaque jour (UTC)
 *   sur les 14 derniers jours.
 */
export function selectBackupsToDelete(entries: readonly BackupEntry[], now: Date): string[] {
  const keep = new Set<string>()

  const manual = entries.filter((e) => e.reason === 'manual').sort(byNewest)
  manual.slice(0, RETENTION.manual).forEach((e) => keep.add(e.fileName))

  const pre = entries.filter((e) => e.reason === 'pre-migration').sort(byNewest)
  pre.slice(0, RETENTION.preMigration).forEach((e) => keep.add(e.fileName))

  const auto = entries.filter((e) => e.reason === 'auto' || e.reason === 'open').sort(byNewest)
  auto.slice(0, RETENTION.autoRecent).forEach((e) => keep.add(e.fileName))
  const limit = now.getTime() - RETENTION.autoDailyDays * 24 * 3600 * 1000
  const seenDays = new Set<string>()
  for (const e of auto) {
    if (e.createdAt.getTime() < limit) continue
    const day = e.createdAt.toISOString().slice(0, 10)
    if (seenDays.has(day)) continue
    seenDays.add(day)
    keep.add(e.fileName)
  }

  return entries.filter((e) => !keep.has(e.fileName)).map((e) => e.fileName)
}

export function listBackups(dir: string): BackupInfo[] {
  if (!existsSync(dir)) return []
  const result: BackupInfo[] = []
  for (const fileName of readdirSync(dir)) {
    const entry = parseBackupName(fileName)
    if (!entry) continue
    try {
      const size = statSync(join(dir, fileName)).size
      result.push({
        fileName,
        reason: entry.reason,
        createdAt: entry.createdAt.toISOString(),
        sizeBytes: size
      })
    } catch {
      /* fichier disparu entre-temps */
    }
  }
  return result.sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.fileName.localeCompare(a.fileName)
  )
}

/**
 * Crée une sauvegarde cohérente de la base ouverte (`VACUUM INTO`, valable même en mode WAL).
 * Écrite sous un nom temporaire puis renommée : jamais de sauvegarde à moitié écrite.
 */
export function createBackup(
  db: DatabaseSync,
  dir: string,
  reason: BackupReason,
  now: Date = new Date()
): BackupInfo {
  mkdirSync(dir, { recursive: true })
  let attempt = 0
  let fileName = backupFileName(reason, now, attempt)
  while (existsSync(join(dir, fileName))) {
    attempt++
    fileName = backupFileName(reason, now, attempt)
  }
  const finalPath = join(dir, fileName)
  const partialPath = `${finalPath}.partial`
  rmSync(partialPath, { force: true })
  try {
    db.prepare('VACUUM INTO ?').run(partialPath)
    renameSync(partialPath, finalPath)
  } catch (error) {
    rmSync(partialPath, { force: true })
    throw error
  }
  pruneBackups(dir, now)
  return {
    fileName,
    reason,
    createdAt: now.toISOString(),
    sizeBytes: statSync(finalPath).size
  }
}

/** Applique la rétention et supprime les fichiers `.partial` orphelins. */
export function pruneBackups(dir: string, now: Date = new Date()): void {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.db.partial')) rmSync(join(dir, name), { force: true })
  }
  const entries = readdirSync(dir)
    .map(parseBackupName)
    .filter((e): e is BackupEntry => e !== null)
  for (const name of selectBackupsToDelete(entries, now)) {
    rmSync(join(dir, name), { force: true })
  }
}

/** Sauvegardes saines, de la plus récente à la plus ancienne (candidates à la restauration). */
export function healthyBackupsNewestFirst(dir: string): BackupInfo[] {
  return listBackups(dir).filter((b) => isDatabaseFileHealthy(join(dir, b.fileName)))
}
