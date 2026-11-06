import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const PROJECT_EXTENSION = '.imagina'
export const DB_FILE = 'project.db'
export const ASSETS_DIR = 'assets'
export const BACKUPS_DIR = 'backups'

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** Nom de dossier valide sous Windows et Linux, dérivé du titre. */
export function sanitizeFolderName(title: string): string {
  let name = title
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
  name = Array.from(name).slice(0, 80).join('')
  name = name.replace(/[. ]+$/u, '')
  if (name.length === 0) name = 'Projet'
  if (RESERVED.test(name.split('.')[0] ?? '')) name = `_${name}`
  return name
}

/** Chemin libre pour un nouveau projet : « Titre.imagina », « Titre (2).imagina »… */
export function uniqueProjectDir(parentDir: string, title: string): string {
  const base = sanitizeFolderName(title)
  let candidate = join(parentDir, `${base}${PROJECT_EXTENSION}`)
  for (let i = 2; existsSync(candidate); i++) {
    candidate = join(parentDir, `${base} (${i})${PROJECT_EXTENSION}`)
  }
  return candidate
}
