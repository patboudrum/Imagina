import { AppError } from './errors'
import {
  cleanFileName,
  normalizeWebUrl,
  RESEARCH_LIMITS,
  type ResearchCreateInput,
  type ResearchImportFile,
  type ResearchLinkKind,
  type ResearchPatch
} from './research'
import { parseNodeId } from './validation'

/** Validation des entrées de la Recherche reçues de l'interface (le processus principal ne fait confiance à rien). */

function obj(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  return value as Record<string, unknown>
}

/** Texte conservé tel quel (espaces compris) : il est enregistré pendant la frappe. */
function rawText(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new AppError('invalid-input')
  return value
}

/** Adresse : vide (retirée) ou adresse web complète. */
export function parseUrlField(value: unknown): string {
  if (typeof value !== 'string' || value.length > RESEARCH_LIMITS.url) {
    throw new AppError('invalid-input')
  }
  if (value.trim() === '') return ''
  const normalized = normalizeWebUrl(value)
  if (normalized === null) throw new AppError('invalid-input')
  return normalized
}

export function parseResearchCreate(value: unknown): ResearchCreateInput {
  const v = obj(value)
  const kind = v['kind']
  if (kind !== 'note' && kind !== 'url' && kind !== 'quote') throw new AppError('invalid-input')
  const input: ResearchCreateInput = {
    kind,
    title: rawText(v['title'], RESEARCH_LIMITS.title).trim(),
    folderId:
      v['folderId'] === null || v['folderId'] === undefined ? null : parseNodeId(v['folderId'])
  }
  if (v['url'] !== undefined && v['url'] !== '') input.url = parseUrlField(v['url'])
  return input
}

export function parseResearchPatch(value: unknown): ResearchPatch {
  const v = obj(value)
  const patch: ResearchPatch = {}
  if (v['title'] !== undefined) patch.title = rawText(v['title'], RESEARCH_LIMITS.title)
  if (v['body'] !== undefined) patch.body = rawText(v['body'], RESEARCH_LIMITS.body)
  if (v['url'] !== undefined) patch.url = parseUrlField(v['url'])
  if (v['source'] !== undefined) patch.source = rawText(v['source'], RESEARCH_LIMITS.source)
  if (v['caption'] !== undefined) patch.caption = rawText(v['caption'], RESEARCH_LIMITS.caption)
  if (v['folderId'] !== undefined) {
    patch.folderId = v['folderId'] === null ? null : parseNodeId(v['folderId'])
  }
  return patch
}

export function parseFolderName(value: unknown): string {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const name = value.trim()
  if (name.length === 0 || name.length > RESEARCH_LIMITS.folderName) {
    throw new AppError('invalid-input')
  }
  return name
}

export function parseLinkInput(value: unknown): {
  itemId: number
  kind: ResearchLinkKind
  targetId: number
} {
  const v = obj(value)
  const kind = v['kind']
  if (kind !== 'node' && kind !== 'entity') throw new AppError('invalid-input')
  return { itemId: parseNodeId(v['itemId']), kind, targetId: parseNodeId(v['targetId']) }
}

/** Identifiants d'étiquettes : entiers distincts, en nombre raisonnable. */
export function parseIdList(value: unknown, max = 500): number[] {
  if (!Array.isArray(value) || value.length > max) throw new AppError('invalid-input')
  const ids = value.map(parseNodeId)
  return [...new Set(ids)]
}

/** Fichiers déposés dans la fenêtre : nom + contenu. La taille est vérifiée à l'import. */
export function parseImportFiles(value: unknown): ResearchImportFile[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > RESEARCH_LIMITS.maxImportBatch
  ) {
    throw new AppError('invalid-input')
  }
  return value.map((item) => {
    const v = obj(item)
    const data = v['data']
    if (!(data instanceof Uint8Array)) throw new AppError('invalid-input')
    if (typeof v['name'] !== 'string') throw new AppError('invalid-input')
    const name = cleanFileName(v['name'])
    if (name.length === 0) throw new AppError('invalid-input')
    return { name, data }
  })
}
