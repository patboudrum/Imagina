import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RecentProject } from '@shared/project'
import { writeFileAtomic } from './atomic-file'
import { DB_FILE } from './project-folder'

export const MAX_RECENTS = 12

export type StoredRecent = Omit<RecentProject, 'exists'>

function isStoredRecent(value: unknown): value is StoredRecent {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v['path'] === 'string' &&
    v['path'].length > 0 &&
    typeof v['title'] === 'string' &&
    typeof v['author'] === 'string' &&
    typeof v['openedAt'] === 'string'
  )
}

/** Lecture tolérante : un fichier absent ou corrompu donne simplement une liste vide. */
export function readRecents(file: string): StoredRecent[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isStoredRecent).slice(0, MAX_RECENTS)
  } catch {
    return []
  }
}

export function addRecent(file: string, entry: StoredRecent): void {
  const others = readRecents(file).filter((r) => r.path !== entry.path)
  writeFileAtomic(file, JSON.stringify([entry, ...others].slice(0, MAX_RECENTS), null, 2))
}

export function removeRecent(file: string, path: string): void {
  writeFileAtomic(
    file,
    JSON.stringify(
      readRecents(file).filter((r) => r.path !== path),
      null,
      2
    )
  )
}

export function listRecents(file: string): RecentProject[] {
  return readRecents(file).map((r) => ({ ...r, exists: existsSync(join(r.path, DB_FILE)) }))
}
