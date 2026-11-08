import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import { isMarkdownName, isTextName, RESEARCH_LIMITS, type ResearchKind } from '@shared/research'
import { ASSETS_DIR } from './project-folder'
import { sniffImage } from './world-images'
import { listZipEntries } from './zip-reader'

/**
 * Fichiers des documents de recherche : copiés dans `assets/research/` (le projet reste
 * autonome). Le type est reconnu au CONTENU (signature), jamais à la seule extension.
 * Un fichier de document supprimé définitivement n'est pas effacé tout de suite : il passe
 * dans `assets/trash/` et n'est détruit qu'après un délai, car les sauvegardes de la base
 * (qui ne contiennent pas les fichiers) peuvent encore y faire référence.
 */

export const RESEARCH_ASSETS_DIR = 'research'
export const ASSET_TRASH_DIR = 'trash'

/** Chemin relatif d'un fichier de document, dans `assets/` (jamais autre chose). */
const ASSET_PATH =
  /^research\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\.[a-z0-9]{1,8})?$/u

export interface FileClass {
  kind: ResearchKind
  mime: string
  ext: string
}

const DAY_MS = 24 * 3600 * 1000

function looksLikeText(data: Uint8Array): boolean {
  const sample = data.subarray(0, 64 * 1024)
  if (sample.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample)
    return true
  } catch {
    // Un caractère coupé à la fin de l'échantillon ne rend pas le fichier binaire.
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(sample.subarray(0, sample.length - 3))
      return true
    } catch {
      return false
    }
  }
}

function extensionOf(name: string): string {
  const ext = /\.([a-z0-9]{1,8})$/iu.exec(name)?.[1]?.toLowerCase()
  return ext ?? ''
}

/** Reconnaît le type d'un fichier d'après son contenu (et son nom pour les formats texte et DOCX). */
export function classifyFile(name: string, data: Uint8Array): FileClass {
  const image = sniffImage(data)
  if (image) return { kind: 'image', mime: image.mime, ext: image.ext }

  const head = Buffer.from(data.subarray(0, 1024)).toString('latin1')
  if (head.includes('%PDF-')) return { kind: 'pdf', mime: 'application/pdf', ext: 'pdf' }

  const ext = extensionOf(name)
  if (
    ext === 'docx' &&
    data.length > 4 &&
    data[0] === 0x50 &&
    data[1] === 0x4b &&
    listZipEntries(Buffer.from(data.buffer, data.byteOffset, data.byteLength)).some(
      (e) => e.name === 'word/document.xml'
    )
  ) {
    return {
      kind: 'docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ext: 'docx'
    }
  }

  if (isTextName(name) && looksLikeText(data)) {
    return isMarkdownName(name)
      ? { kind: 'text', mime: 'text/markdown', ext: 'md' }
      : { kind: 'text', mime: 'text/plain', ext: 'txt' }
  }

  return { kind: 'file', mime: 'application/octet-stream', ext }
}

export interface StoredFile {
  path: string
  size: number
  sha256: string
}

function assetsDir(projectDir: string): string {
  return join(projectDir, ASSETS_DIR)
}

/** Copie le contenu dans `assets/research/` : fichier temporaire puis renommage (jamais à moitié écrit). */
export function storeFile(projectDir: string, data: Uint8Array, ext: string): StoredFile {
  if (data.length === 0 || data.length > RESEARCH_LIMITS.fileBytes) {
    throw new AppError('invalid-input')
  }
  const dir = join(assetsDir(projectDir), RESEARCH_ASSETS_DIR)
  const path = `${RESEARCH_ASSETS_DIR}/${randomUUID()}${ext ? `.${ext}` : ''}`
  if (!ASSET_PATH.test(path)) throw new AppError('invalid-input')
  const target = join(assetsDir(projectDir), path)
  const temp = `${target}.tmp`
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(temp, data)
    renameSync(temp, target)
  } catch {
    rmSync(temp, { force: true })
    throw new AppError('io-error')
  }
  return {
    path,
    size: data.length,
    sha256: createHash('sha256').update(data).digest('hex')
  }
}

/** Taille d'un fichier du disque, vérifiée avant de le lire en mémoire. */
export function readSourceFile(sourcePath: string): Buffer {
  let size: number
  try {
    size = statSync(sourcePath).size
  } catch {
    throw new AppError('io-error')
  }
  if (size === 0 || size > RESEARCH_LIMITS.fileBytes) throw new AppError('invalid-input')
  try {
    return readFileSync(sourcePath)
  } catch {
    throw new AppError('io-error')
  }
}

/**
 * Chemin absolu d'un fichier de document. Si le fichier manque mais se trouve dans la
 * corbeille des fichiers (base restaurée depuis une sauvegarde), il est remis en place.
 * Retourne null si le chemin n'est pas valide ou si le fichier est introuvable.
 */
export function resolveAssetPath(projectDir: string, relPath: string): string | null {
  if (!ASSET_PATH.test(relPath)) return null
  const full = join(assetsDir(projectDir), relPath)
  if (existsSync(full)) return full
  const trashed = join(
    assetsDir(projectDir),
    ASSET_TRASH_DIR,
    relPath.slice(RESEARCH_ASSETS_DIR.length + 1)
  )
  if (existsSync(trashed)) {
    try {
      mkdirSync(join(assetsDir(projectDir), RESEARCH_ASSETS_DIR), { recursive: true })
      renameSync(trashed, full)
      return full
    } catch {
      return null
    }
  }
  return null
}

/** Supprime un fichier d'un document : mis de côté (date de mise de côté = `now`), pas détruit. */
export function discardAsset(projectDir: string, relPath: string, now: Date): void {
  if (!ASSET_PATH.test(relPath)) return
  const full = join(assetsDir(projectDir), relPath)
  if (!existsSync(full)) return
  const trashDir = join(assetsDir(projectDir), ASSET_TRASH_DIR)
  try {
    mkdirSync(trashDir, { recursive: true })
    const target = join(trashDir, relPath.slice(RESEARCH_ASSETS_DIR.length + 1))
    renameSync(full, target)
    utimesSync(target, now, now)
  } catch {
    // Impossible de le mettre de côté : on le laisse en place (jamais de perte, au pire un orphelin).
  }
}

/** Supprime un fichier tout juste copié dont la base n'a pas retenu l'existence. */
export function removeStoredFile(projectDir: string, relPath: string): void {
  if (ASSET_PATH.test(relPath)) rmSync(join(assetsDir(projectDir), relPath), { force: true })
}

/** Détruit les fichiers mis de côté depuis plus de `graceDays` jours. Retourne leur nombre. */
export function purgeExpiredAssets(projectDir: string, now: Date, graceDays: number): number {
  const trashDir = join(assetsDir(projectDir), ASSET_TRASH_DIR)
  if (!existsSync(trashDir)) return 0
  let removed = 0
  for (const name of readdirSync(trashDir)) {
    const full = join(trashDir, name)
    try {
      if (now.getTime() - statSync(full).mtimeMs > graceDays * DAY_MS) {
        rmSync(full, { force: true })
        removed++
      }
    } catch {
      /* fichier disparu ou illisible : sans importance */
    }
  }
  return removed
}
