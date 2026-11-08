import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import { WORLD_LIMITS } from '@shared/world'
import { ASSETS_DIR } from './project-folder'

/**
 * Image d'une fiche du Monde (portrait, carte, illustration) : copiée dans le projet
 * (`assets/world/`) pour qu'il reste autonome. Le type est reconnu à la SIGNATURE du fichier
 * (pas à son extension) ; SVG exclu (le format peut contenir des scripts).
 */

export const WORLD_ASSETS_DIR = 'world'

const FILE_NAME = /^[0-9]+-[0-9]+\.(png|jpg|gif|webp)$/u

const TYPES = [
  {
    ext: 'png',
    mime: 'image/png',
    test: (b: Buffer): boolean =>
      b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  },
  {
    ext: 'jpg',
    mime: 'image/jpeg',
    test: (b: Buffer): boolean => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  },
  {
    ext: 'gif',
    mime: 'image/gif',
    test: (b: Buffer): boolean => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1'))
  },
  {
    ext: 'webp',
    mime: 'image/webp',
    test: (b: Buffer): boolean =>
      b.subarray(0, 4).toString('latin1') === 'RIFF' &&
      b.subarray(8, 12).toString('latin1') === 'WEBP'
  }
] as const

/** Type d'image reconnu à la signature du fichier (null si ce n'est pas une image acceptée). */
export function sniffImage(buffer: Uint8Array): (typeof TYPES)[number] | null {
  return sniff(Buffer.from(buffer.buffer, buffer.byteOffset, Math.min(buffer.byteLength, 16)))
}

function sniff(buffer: Buffer): (typeof TYPES)[number] | null {
  return TYPES.find((type) => type.test(buffer)) ?? null
}

/** Dossier des images du Monde (créé au besoin). */
function worldDir(projectDir: string): string {
  const dir = join(projectDir, ASSETS_DIR, WORLD_ASSETS_DIR)
  mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * Copie `sourcePath` dans le projet et retourne le nom du fichier créé. Écriture dans un
 * fichier temporaire puis renommage : jamais d'image à moitié copiée.
 */
export function importImage(
  projectDir: string,
  entityId: number,
  sourcePath: string,
  stamp: number
): string {
  let size: number
  try {
    size = statSync(sourcePath).size
  } catch {
    throw new AppError('io-error')
  }
  if (size === 0 || size > WORLD_LIMITS.imageBytes) throw new AppError('invalid-input')
  let data: Buffer
  try {
    data = readFileSync(sourcePath)
  } catch {
    throw new AppError('io-error')
  }
  const type = sniff(data)
  if (!type) throw new AppError('invalid-input')

  const dir = worldDir(projectDir)
  const name = `${entityId}-${stamp}.${type.ext}`
  const target = join(dir, name)
  const temp = `${target}.tmp`
  try {
    writeFileSync(temp, data)
    renameSync(temp, target)
  } catch {
    rmSync(temp, { force: true })
    throw new AppError('io-error')
  }
  return name
}

/** Supprime un fichier image du projet (silencieux s'il n'existe plus). */
export function removeImage(projectDir: string, file: string | null): void {
  if (file === null || !FILE_NAME.test(file)) return
  rmSync(join(projectDir, ASSETS_DIR, WORLD_ASSETS_DIR, file), { force: true })
}

/** Image sous forme d'URL `data:` (la CSP de l'application n'autorise pas `file:`). */
export function readImageDataUrl(projectDir: string, file: string | null): string | null {
  if (file === null || !FILE_NAME.test(file)) return null
  const path = join(projectDir, ASSETS_DIR, WORLD_ASSETS_DIR, file)
  if (!existsSync(path)) return null
  const buffer = readFileSync(path)
  const type = sniff(buffer)
  if (!type) return null
  return `data:${type.mime};base64,${buffer.toString('base64')}`
}
