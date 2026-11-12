import { randomUUID } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { AppError } from '@shared/errors'
import {
  IMPORT_LIMITS,
  countImport,
  type ImportApplyInput,
  type ImportFormat,
  type ImportOptions,
  type ImportOutcome,
  type ImportPreview
} from '@shared/import'
import type { ProjectSession } from '../data/project-session'
import { parseDocx } from './docx-import'
import { parseMarkdown } from './markdown-import'
import { detectTitles, type ParsedDocument } from './model'
import {
  buildPlan,
  defaultOptions,
  flattenPlan,
  hasDetectableTitles,
  levelsOf,
  toInsertTree
} from './plan'
import { decodeText, looksBinary, parseText } from './text-import'

/** Import d'un manuscrit : lecture du fichier, aperçu, application. Sans Electron (testable seule). */

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]

/** Titre proposé à partir du nom du fichier (« mon_roman.docx » → « mon roman »). */
export function titleFromFile(name: string): string {
  const base = name.slice(0, name.length - extname(name).length)
  return base.replace(/[_]+/gu, ' ').replace(/\s+/gu, ' ').trim()
}

/** Format d'après l'extension, confirmé par le contenu. Les anciens formats ne sont pas lus. */
function formatOf(name: string, head: Buffer): ImportFormat {
  const ext = extname(name).toLowerCase()
  const isZip = ZIP_MAGIC.every((byte, i) => head[i] === byte)
  if (ext === '.docx') {
    if (!isZip) throw new AppError('import-unreadable')
    return 'docx'
  }
  if (ext === '.md' || ext === '.markdown' || ext === '.mdown') return 'md'
  if (ext === '.txt' || ext === '.text' || ext === '') return 'txt'
  throw new AppError('import-unreadable')
}

export interface LoadedImport {
  token: string
  fileName: string
  format: ImportFormat
  document: ParsedDocument
}

/** Lit un fichier choisi par l'utilisateur. Lève `import-unreadable`, `import-too-large` ou `import-empty`. */
export function loadImportFile(path: string): LoadedImport {
  let size: number
  let data: Buffer
  try {
    size = statSync(path).size
    if (size > IMPORT_LIMITS.fileBytes) throw new AppError('import-too-large')
    data = readFileSync(path)
  } catch (error) {
    throw error instanceof AppError ? error : new AppError('io-error')
  }
  const fileName = basename(path)
  const format = formatOf(fileName, data)
  let document: ParsedDocument
  if (format === 'docx') document = parseDocx(data)
  else {
    if (looksBinary(data)) throw new AppError('import-unreadable')
    const decoded = decodeText(data)
    document = format === 'md' ? parseMarkdown(decoded.text) : parseText(decoded.text)
    document.warnings.encoding = decoded.encoding
  }
  if (!document.blocks.some((b) => b.t !== 'break')) throw new AppError('import-empty')
  return { token: randomUUID(), fileName, format, document }
}

export function initialOptions(loaded: LoadedImport): ImportOptions {
  return defaultOptions(loaded.document.blocks)
}

/** Aperçu : ce qui serait créé avec ces réglages. */
export function buildPreview(loaded: LoadedImport, options: ImportOptions): ImportPreview {
  const { blocks } = loaded.document
  const plan = buildPlan(blocks, options, titleFromFile(loaded.fileName))
  const flat = flattenPlan(plan)
  const nodes = flat.map((f) => f.preview)
  return {
    token: loaded.token,
    fileName: loaded.fileName,
    format: loaded.format,
    options,
    levels: levelsOf(options.detectTitles ? detectTitles(blocks) : blocks),
    sceneLevel: plan.sceneLevel,
    hasBreaks: blocks.some((b) => b.t === 'break'),
    hasDetectableTitles: hasDetectableTitles(blocks),
    nodes,
    totals: countImport(nodes, new Set()),
    warnings: loaded.document.warnings
  }
}

/** Ajoute le manuscrit au projet. L'import refait son calcul : l'aperçu n'est qu'une vue. */
export function applyImport(
  session: ProjectSession,
  loaded: LoadedImport,
  input: ImportApplyInput
): ImportOutcome {
  const plan = buildPlan(loaded.document.blocks, input.options, titleFromFile(loaded.fileName))
  const flat = flattenPlan(plan)
  const result = countImport(
    flat.map((f) => f.preview),
    new Set(input.excluded)
  )
  if (result.parts + result.chapters + result.scenes === 0) throw new AppError('import-empty')
  const roots = toInsertTree(plan, input.excluded)
  // Un import qui crée des parties va à la racine ; sinon il peut aller dans une partie existante.
  const parentId = roots.some((r) => r.kind === 'part') ? null : input.parentId
  return { change: session.importManuscript(roots, parentId), result }
}

/** Un seul import en attente à la fois : il disparaît quand on en choisit un autre ou quand on annule. */
export class PendingImport {
  private current: LoadedImport | null = null

  set(loaded: LoadedImport): void {
    this.current = loaded
  }

  get(token: string): LoadedImport {
    if (!this.current || this.current.token !== token) throw new AppError('import-expired')
    return this.current
  }

  clear(token?: string): void {
    if (token === undefined || this.current?.token === token) this.current = null
  }
}
