import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { BackupInfo, BackupReason } from '@shared/project'
import { isDatabaseFileHealthy } from './database'

const NAME_RE =
  /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(auto|manual|open|pre-migration)(?:-(\d+))?\.db$/

/** Politique de rétention (voir ADR-007). */
export const RETENTION = {
  manual: 20,
  preMigration: 5,
  autoRecent: 10,
  autoDailyDays: 14
} as const

/** Politique de conservation (les sauvegardes manuelles et avant migration ont un nombre fixe). */
export interface RetentionPolicy {
  autoRecent: number
  autoDailyDays: number
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  autoRecent: RETENTION.autoRecent,
  autoDailyDays: RETENTION.autoDailyDays
}

export interface BackupEntry {
  fileName: string
  reason: BackupReason
  createdAt: Date
  /** Rang parmi les copies de la même seconde (1 = sans suffixe, 2 = « -2 »…). */
  attempt: number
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
  const [, y, mo, d, h, mi, s, reason, suffix] = m
  const createdAt = new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!))
  return { fileName, reason: reason as BackupReason, createdAt, attempt: suffix ? +suffix : 1 }
}

// À la seconde près, la copie portant le plus grand suffixe est la plus récente (jamais l'ordre
// alphabétique : « …-auto.db » passerait devant « …-auto-2.db » et la copie du jour serait effacée).
const byNewest = (a: BackupEntry, b: BackupEntry): number =>
  b.createdAt.getTime() - a.createdAt.getTime() ||
  b.attempt - a.attempt ||
  b.fileName.localeCompare(a.fileName)

/**
 * Sélectionne les sauvegardes à supprimer :
 * - manuelles : les 20 plus récentes ;
 * - avant migration : les 5 plus récentes ;
 * - automatiques / à l'ouverture : les N plus récentes + la plus récente de chaque jour (UTC)
 *   sur les D derniers jours (10 et 14 par défaut ; réglables dans les Paramètres).
 */
export function selectBackupsToDelete(
  entries: readonly BackupEntry[],
  now: Date,
  policy: RetentionPolicy = DEFAULT_RETENTION
): string[] {
  const keep = new Set<string>()

  const manual = entries.filter((e) => e.reason === 'manual').sort(byNewest)
  manual.slice(0, RETENTION.manual).forEach((e) => keep.add(e.fileName))

  const pre = entries.filter((e) => e.reason === 'pre-migration').sort(byNewest)
  pre.slice(0, RETENTION.preMigration).forEach((e) => keep.add(e.fileName))

  const auto = entries.filter((e) => e.reason === 'auto' || e.reason === 'open').sort(byNewest)
  auto.slice(0, policy.autoRecent).forEach((e) => keep.add(e.fileName))
  const limit = now.getTime() - policy.autoDailyDays * 24 * 3600 * 1000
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
  const result: (BackupInfo & { attempt: number })[] = []
  for (const fileName of readdirSync(dir)) {
    const entry = parseBackupName(fileName)
    if (!entry) continue
    try {
      const size = statSync(join(dir, fileName)).size
      result.push({
        fileName,
        reason: entry.reason,
        createdAt: entry.createdAt.toISOString(),
        sizeBytes: size,
        attempt: entry.attempt
      })
    } catch {
      /* fichier disparu entre-temps */
    }
  }
  return result
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        b.attempt - a.attempt ||
        b.fileName.localeCompare(a.fileName)
    )
    .map(({ attempt: _attempt, ...info }) => info)
}

/** Instant tronqué à la seconde (précision des noms de fichiers). */
function second(date: Date): number {
  return Math.floor(date.getTime() / 1000) * 1000
}

/**
 * Crée une sauvegarde cohérente de la base ouverte (`VACUUM INTO`, valable même en mode WAL).
 * Écrite sous un nom temporaire puis renommée : jamais de sauvegarde à moitié écrite.
 */
export function createBackup(
  db: DatabaseSync,
  dir: string,
  reason: BackupReason,
  now: Date = new Date(),
  policy: RetentionPolicy = DEFAULT_RETENTION
): BackupInfo {
  mkdirSync(dir, { recursive: true })
  // Plusieurs copies dans la même seconde : le suffixe ne fait que croître, même si l'élagage a
  // libéré un nom plus bas (le réutiliser ferait passer la copie la plus récente pour la plus ancienne).
  const sameSecond = readdirSync(dir)
    .map(parseBackupName)
    .filter(
      (e): e is BackupEntry =>
        e !== null && e.reason === reason && e.createdAt.getTime() === second(now)
    )
  let attempt = sameSecond.length === 0 ? 0 : Math.max(...sameSecond.map((e) => e.attempt))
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
  const sizeBytes = statSync(finalPath).size
  pruneBackups(dir, now, policy)
  return { fileName, reason, createdAt: now.toISOString(), sizeBytes }
}

/** Applique la rétention et supprime les fichiers `.partial` orphelins. */
export function pruneBackups(
  dir: string,
  now: Date = new Date(),
  policy: RetentionPolicy = DEFAULT_RETENTION
): void {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.db.partial')) rmSync(join(dir, name), { force: true })
  }
  const entries = readdirSync(dir)
    .map(parseBackupName)
    .filter((e): e is BackupEntry => e !== null)
  for (const name of selectBackupsToDelete(entries, now, policy)) {
    rmSync(join(dir, name), { force: true })
  }
}

/** Sauvegardes saines, de la plus récente à la plus ancienne (candidates à la restauration). */
export function healthyBackupsNewestFirst(dir: string): BackupInfo[] {
  return listBackups(dir).filter((b) => isDatabaseFileHealthy(join(dir, b.fileName)))
}
