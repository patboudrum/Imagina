import type { DatabaseSync } from 'node:sqlite'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import { EXPORT_LIMITS, type ExportTemplate, type TemplateOptions } from '@shared/export'
import { readTemplateOptions } from '@shared/export-validation'
import type { ExportSource, SourceNode } from '../export/model'
import { readCoverImage, type CoverImage } from '../export/image'
import { writeZipAtomic } from '../export/zip-writer'
import { ASSETS_DIR, sanitizeFolderName, PROJECT_EXTENSION } from './project-folder'

/** Export : lecture du manuscrit, modèles enregistrés, couverture, archive complète du projet. */

// ───────────────────────── Source ─────────────────────────

/** Tout ce qu'il faut pour composer un export (éléments hors corbeille, texte compris). */
export function loadExportSource(db: DatabaseSync): ExportSource {
  const meta = db
    .prepare('SELECT title, author, genre, language, synopsis FROM project WHERE id = 1')
    .get() as { title: string; author: string; genre: string; language: string; synopsis: string }
  const statuses = db.prepare('SELECT id, name FROM status ORDER BY position').all() as unknown as {
    id: number
    name: string
  }[]
  const rows = db
    .prepare(
      `SELECT id, parent_id, kind, position, title, synopsis, notes, status_id, content_json
         FROM node WHERE trashed_at IS NULL`
    )
    .all() as unknown as {
    id: number
    parent_id: number | null
    kind: SourceNode['kind']
    position: number
    title: string
    synopsis: string
    notes: string
    status_id: number | null
    content_json: string
  }[]
  return {
    meta,
    statuses,
    nodes: rows.map((r) => ({
      id: r.id,
      parentId: r.parent_id,
      kind: r.kind,
      position: r.position,
      title: r.title,
      synopsis: r.synopsis,
      notes: r.notes,
      statusId: r.status_id,
      contentJson: r.kind === 'scene' ? r.content_json : ''
    }))
  }
}

// ───────────────────────── Modèles enregistrés ─────────────────────────

export function listUserTemplates(db: DatabaseSync): ExportTemplate[] {
  const rows = db
    .prepare('SELECT id, name, options FROM export_template ORDER BY position, id')
    .all() as unknown as { id: number; name: string; options: string }[]
  return rows.map((r) => {
    let parsed: unknown = null
    try {
      parsed = JSON.parse(r.options)
    } catch {
      /* options abîmées : valeurs par défaut */
    }
    return {
      id: `user:${r.id}`,
      name: r.name,
      builtin: false,
      options: readTemplateOptions(parsed)
    }
  })
}

/** Crée le modèle, ou remplace les options d'un modèle du même nom. */
export function saveUserTemplate(
  db: DatabaseSync,
  name: string,
  options: TemplateOptions,
  now: Date
): void {
  const json = JSON.stringify(options)
  const existing = db.prepare('SELECT id FROM export_template WHERE name = ?').get(name) as
    { id: number } | undefined
  if (existing) {
    db.prepare('UPDATE export_template SET options = ? WHERE id = ?').run(json, existing.id)
    return
  }
  const count = db.prepare('SELECT COUNT(*) AS n FROM export_template').get() as { n: number }
  if (count.n >= EXPORT_LIMITS.maxTemplates) throw new AppError('limit-reached')
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM export_template').get() as {
    p: number
  }
  db.prepare(
    'INSERT INTO export_template (name, options, position, created_at) VALUES (?, ?, ?, ?)'
  ).run(name, json, last.p + 1, now.toISOString())
}

export function deleteUserTemplate(db: DatabaseSync, id: number): void {
  const result = db.prepare('DELETE FROM export_template WHERE id = ?').run(id)
  if (Number(result.changes) === 0) throw new AppError('template-not-found')
}

// ───────────────────────── Couverture ─────────────────────────

const EXPORT_ASSETS_DIR = 'export'
const COVER_NAMES = ['cover.png', 'cover.jpg'] as const

function coverDir(projectDir: string): string {
  return join(projectDir, ASSETS_DIR, EXPORT_ASSETS_DIR)
}

/** Couverture du projet (PNG ou JPEG relus à la signature), ou null. */
export function readCover(projectDir: string): CoverImage | null {
  for (const name of COVER_NAMES) {
    const path = join(coverDir(projectDir), name)
    if (!existsSync(path)) continue
    try {
      const image = readCoverImage(readFileSync(path))
      if (image) return image
    } catch {
      /* illisible : comme absente */
    }
  }
  return null
}

/** Copie une image choisie par l'utilisateur dans `assets/export/` (atomique) ; PNG et JPEG seulement. */
export function importCover(projectDir: string, sourcePath: string): CoverImage {
  let size: number
  let data: Buffer
  try {
    size = statSync(sourcePath).size
    if (size === 0 || size > EXPORT_LIMITS.coverBytes) throw new AppError('invalid-input')
    data = readFileSync(sourcePath)
  } catch (error) {
    throw error instanceof AppError ? error : new AppError('io-error')
  }
  const image = readCoverImage(data)
  if (!image) throw new AppError('invalid-input')
  const dir = coverDir(projectDir)
  mkdirSync(dir, { recursive: true })
  const target = join(dir, `cover.${image.ext}`)
  const temp = `${target}.tmp`
  try {
    writeFileSync(temp, data)
    renameSync(temp, target)
  } catch {
    rmSync(temp, { force: true })
    throw new AppError('io-error')
  }
  // L'autre format, s'il existait, n'est plus la couverture.
  for (const name of COVER_NAMES) {
    if (name !== `cover.${image.ext}`) rmSync(join(dir, name), { force: true })
  }
  return image
}

export function removeCover(projectDir: string): void {
  for (const name of COVER_NAMES) rmSync(join(coverDir(projectDir), name), { force: true })
}

// ───────────────────────── Archive complète ─────────────────────────

function* walkFiles(root: string, prefix: string): Generator<{ path: string; name: string }> {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    // Jamais de lien symbolique (il pourrait pointer hors du projet), ni de fichier temporaire.
    if (entry.isSymbolicLink()) continue
    if (/\.(tmp|partial)$/u.test(entry.name)) continue
    const path = join(root, entry.name)
    const name = `${prefix}/${entry.name}`
    if (entry.isDirectory()) yield* walkFiles(path, name)
    else if (entry.isFile()) yield { path, name }
  }
}

const README = `Archive d'un projet IMAGINA
===========================

Cette archive contient le projet complet : la base de données (project.db, cohérente au
moment de l'archivage) et tous les fichiers du projet (images du Monde, documents de
recherche, couverture).

Pour retrouver le projet :
  1. Extraire l'archive dans un dossier de votre choix (n'importe quel logiciel ZIP).
  2. Dans IMAGINA : « Ouvrir un projet » et choisir le dossier se terminant par .imagina.

Les sauvegardes automatiques (dossier backups) ne sont pas incluses : l'archive est elle-même
une sauvegarde complète.
`

/**
 * Archive ZIP du projet : un dossier « Titre.imagina » prêt à être rouvert (project.db cohérent,
 * obtenu par `VACUUM INTO`, et tout `assets/`), plus un LISEZMOI. Écriture atomique.
 */
export function createProjectArchive(
  db: DatabaseSync,
  projectDir: string,
  title: string,
  targetPath: string
): { files: number; bytes: number } {
  const root = `${sanitizeFolderName(title)}${PROJECT_EXTENSION}`
  const snapshot = `${targetPath}.${process.pid}.db.partial`
  rmSync(snapshot, { force: true })
  try {
    try {
      db.prepare('VACUUM INTO ?').run(snapshot)
    } catch (error) {
      throw new AppError('io-error', String(error))
    }
    return writeZipAtomic(targetPath, (zip) => {
      zip.addFile('LISEZMOI.txt', README)
      zip.addFile(`${root}/project.db`, readFileSync(snapshot))
      for (const file of walkFiles(join(projectDir, ASSETS_DIR), `${root}/${ASSETS_DIR}`)) {
        // Les images et PDF sont déjà compressés : on ne les recompresse pas.
        const store = /\.(png|jpe?g|gif|webp|pdf|docx|epub|zip)$/iu.test(file.name)
        zip.addFile(file.name, readFileSync(file.path), { store })
      }
    })
  } finally {
    rmSync(snapshot, { force: true })
  }
}
