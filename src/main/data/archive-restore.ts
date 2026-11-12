import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import { isDatabaseFileHealthy } from './database'
import {
  ASSETS_DIR,
  BACKUPS_DIR,
  DB_FILE,
  PROJECT_EXTENSION,
  uniqueProjectDir
} from './project-folder'
import { ZipFile, type ZipFileEntry } from './zip-file'

/**
 * Restauration d'une archive ZIP de projet (celle de la section Export, ou un dossier `.imagina`
 * zippé par le système) dans un NOUVEAU dossier : un projet existant n'est jamais écrasé.
 *
 * Garde-fous : seuls `project.db` et `assets/` sont extraits, vers des chemins reconstruits
 * (aucun nom de l'archive n'est utilisé tel quel) ; noms absolus, `..`, antislash, lettre de
 * lecteur, lien symbolique, entrée chiffrée ou en double : refusés ; taille par fichier et totale
 * bornées ; somme de contrôle de chaque fichier ; extraction dans un dossier temporaire, puis
 * renommage seulement une fois la base vérifiée.
 */

export const RESTORE_LIMITS = {
  /** Taille d'un fichier de l'archive une fois décompressé (la base ou un document de recherche). */
  fileBytes: 1024 * 1024 * 1024,
  /** Taille totale décompressée. */
  totalBytes: 8 * 1024 * 1024 * 1024
} as const

const S_IFMT = 0o170000
const S_IFLNK = 0o120000

interface Planned {
  entry: ZipFileEntry
  /** Chemin relatif au dossier du projet (`project.db`, `assets/...`). */
  relative: string
}

/** Segments d'un nom d'entrée, ou null s'il est dangereux. */
function safeSegments(name: string): string[] | null {
  if (name === '' || name.includes('\u0000') || name.includes('\\') || name.startsWith('/'))
    return null
  if (/^[a-zA-Z]:/u.test(name)) return null
  const segments = name.split('/').filter((s, i, all) => !(s === '' && i === all.length - 1))
  if (segments.length === 0) return null
  for (const s of segments) {
    if (s === '' || s === '.' || s === '..') return null
    // Windows : « fichier. » et « fichier  » désignent un autre nom que celui qu'on voit.
    // eslint-disable-next-line no-control-regex
    if (/[<>:"|?*\u0000-\u001f]/u.test(s) || /[. ]$/u.test(s)) return null
  }
  return segments
}

/** Ce qu'il faut extraire d'une archive, ou une erreur. Ne touche pas au disque. */
export function planRestore(entries: readonly ZipFileEntry[]): {
  root: string | null
  files: Planned[]
} {
  const seen = new Set<string>()
  const files: Planned[] = []
  let root: string | null = null
  let total = 0
  let hasDb = false

  for (const entry of entries) {
    const isDir = entry.name.endsWith('/')
    const segments = safeSegments(entry.name)
    if (segments === null) throw new AppError('archive-unsafe')
    const key = segments.join('/').toLowerCase()
    if (seen.has(key)) throw new AppError('archive-unsafe')
    seen.add(key)
    if ((entry.flags & 1) !== 0) throw new AppError('archive-unsafe') // chiffrée
    const mode = (entry.externalAttrs >>> 16) & S_IFMT
    if (mode === S_IFLNK) throw new AppError('archive-unsafe')
    if (isDir) continue

    // Le fichier LISEZMOI.txt est à la racine ; tout le reste sous UN dossier « Titre.imagina ».
    if (segments.length === 1) {
      if (segments[0] === 'LISEZMOI.txt') continue
      throw new AppError('archive-invalid')
    }
    const [top, ...rest] = segments as [string, ...string[]]
    if (root !== null && root !== top) throw new AppError('archive-invalid')
    root = top

    const relative = rest.join('/')
    const first = rest[0] as string
    if (relative === DB_FILE) hasDb = true
    else if (first !== ASSETS_DIR || rest.length < 2) continue // sauvegardes, journaux de la base : ignorés

    if (entry.uncompressedSize > RESTORE_LIMITS.fileBytes) throw new AppError('archive-too-large')
    total += entry.uncompressedSize
    if (total > RESTORE_LIMITS.totalBytes) throw new AppError('archive-too-large')
    files.push({ entry, relative })
  }
  if (root === null || !hasDb) throw new AppError('archive-invalid')
  return { root, files }
}

/** Nom proposé au projet restauré : le dossier de l'archive, sans « .imagina ». */
function projectNameOf(root: string): string {
  return root.toLowerCase().endsWith(PROJECT_EXTENSION)
    ? root.slice(0, root.length - PROJECT_EXTENSION.length)
    : root
}

function isNoSpace(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'ENOSPC'
}

/**
 * Extrait l'archive dans un nouveau dossier `Titre.imagina` de `parentDir` et retourne son chemin.
 * En cas d'échec, rien ne reste sur le disque.
 */
export function restoreArchive(zipPath: string, parentDir: string): string {
  const zip = ZipFile.open(zipPath)
  const staging = join(parentDir, `.imagina-restauration-${process.pid}-${Date.now()}.partial`)
  try {
    const { root, files } = planRestore(zip.entries)
    const projectDir = join(staging, 'projet')
    mkdirSync(join(projectDir, ASSETS_DIR), { recursive: true })
    mkdirSync(join(projectDir, BACKUPS_DIR), { recursive: true })
    for (const { entry, relative } of files) {
      const target = join(projectDir, ...relative.split('/'))
      mkdirSync(join(target, '..'), { recursive: true })
      // `wx` : jamais d'écrasement, même si l'archive contenait deux fois le même nom.
      writeFileSync(target, zip.read(entry, RESTORE_LIMITS.fileBytes), { flag: 'wx' })
    }
    const dbPath = join(projectDir, DB_FILE)
    if (!existsSync(dbPath) || !isDatabaseFileHealthy(dbPath)) throw new AppError('archive-invalid')
    const finalDir = uniqueProjectDir(parentDir, projectNameOf(root ?? 'Projet'))
    renameSync(projectDir, finalDir)
    return finalDir
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(isNoSpace(error) ? 'disk-full' : 'io-error', String(error))
  } finally {
    zip.close()
    rmSync(staging, { recursive: true, force: true })
  }
}
