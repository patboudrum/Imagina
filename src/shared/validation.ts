import { AppError } from './errors'
import {
  isNodeKind,
  isProjectKind,
  type NewProjectInput,
  type NodeKind,
  type NodeMetaPatch
} from './project'

export const LIMITS = {
  title: 200,
  author: 200,
  genre: 100,
  synopsis: 10_000,
  nodeTitle: 300,
  nodeSynopsis: 5_000,
  nodeNotes: 200_000,
  nodeMeta: 200,
  labelName: 60,
  snapshotLabel: 120,
  maxStatuses: 30,
  maxTags: 200,
  wordGoal: 10_000_000
} as const

/** Texte libre conservé tel quel (espaces compris) : les champs de fiche sont enregistrés pendant la frappe. */
function rawText(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new AppError('invalid-input')
  return value
}

function str(value: unknown, max: number, { required = false } = {}): string {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const trimmed = value.trim()
  if (required && trimmed.length === 0) throw new AppError('invalid-input')
  if (trimmed.length > max) throw new AppError('invalid-input')
  return trimmed
}

export function wordGoal(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new AppError('invalid-input')
  if (value < 0 || value > LIMITS.wordGoal) throw new AppError('invalid-input')
  return value
}

/** Valide (et nettoie) les données d'un nouveau projet reçues de l'interface. */
export function parseNewProjectInput(value: unknown): NewProjectInput {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  if (!isProjectKind(v['kind'])) throw new AppError('invalid-input')
  return {
    title: str(v['title'], LIMITS.title, { required: true }),
    author: str(v['author'] ?? '', LIMITS.author),
    genre: str(v['genre'] ?? '', LIMITS.genre),
    kind: v['kind'],
    synopsis: str(v['synopsis'] ?? '', LIMITS.synopsis),
    wordGoal: wordGoal(v['wordGoal'])
  }
}

export function parseNodeTitle(value: unknown): string {
  return str(value, LIMITS.nodeTitle)
}

export function parseNodeId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseCreateNode(value: unknown): {
  kind: NodeKind
  parentId: number | null
  title: string
  index?: number
} {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  if (!isNodeKind(v['kind'])) throw new AppError('invalid-input')
  const parentId = v['parentId'] === null ? null : parseNodeId(v['parentId'])
  const base = { kind: v['kind'], parentId, title: parseNodeTitle(v['title'] ?? '') }
  return v['index'] === undefined ? base : { ...base, index: parseIndex(v['index']) }
}

/** Objectif de mots reçu de l'interface : entier positif, ou null pour le retirer (0 = retiré). */
export function parseGoal(value: unknown): number | null {
  const goal = wordGoal(value)
  return goal === 0 ? null : goal
}

/** Rang d'insertion demandé par l'interface (entier ≥ 0). */
export function parseIndex(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000) {
    throw new AppError('invalid-input')
  }
  return value
}

export function parseNodeKind(value: unknown): NodeKind {
  if (!isNodeKind(value)) throw new AppError('invalid-input')
  return value
}

/** Destination d'un déplacement : nouveau parent (null = racine) et rang final. */
export function parseMove(value: unknown): { id: number; parentId: number | null; index: number } {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  return {
    id: parseNodeId(v['id']),
    parentId: v['parentId'] === null ? null : parseNodeId(v['parentId']),
    index: parseIndex(v['index'])
  }
}

/** Champs de fiche : seuls les champs présents sont retenus, chacun validé. */
export function parseMetaPatch(value: unknown): NodeMetaPatch {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  const patch: NodeMetaPatch = {}
  if (v['synopsis'] !== undefined) patch.synopsis = rawText(v['synopsis'], LIMITS.nodeSynopsis)
  if (v['notes'] !== undefined) patch.notes = rawText(v['notes'], LIMITS.nodeNotes)
  if (v['pov'] !== undefined) patch.pov = rawText(v['pov'], LIMITS.nodeMeta)
  if (v['location'] !== undefined) patch.location = rawText(v['location'], LIMITS.nodeMeta)
  if (v['storyDate'] !== undefined) patch.storyDate = rawText(v['storyDate'], LIMITS.nodeMeta)
  if (v['statusId'] !== undefined) {
    patch.statusId = v['statusId'] === null ? null : parseNodeId(v['statusId'])
  }
  return patch
}

export function parseIdList(value: unknown): number[] {
  if (!Array.isArray(value) || value.length > 10_000) throw new AppError('invalid-input')
  const ids = value.map(parseNodeId)
  return [...new Set(ids)]
}

export function parseLabelName(value: unknown): string {
  return str(value, LIMITS.labelName, { required: true })
}

/** Couleur d'étiquette ou de statut : `#rrggbb`. */
export function parseColor(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new AppError('invalid-input')
  }
  return value.toLowerCase()
}

export function parseLabelInput(value: unknown): { name: string; color: string } {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  return { name: parseLabelName(v['name']), color: parseColor(v['color']) }
}

export function parseLabelPatch(value: unknown): { name?: string; color?: string } {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  const patch: { name?: string; color?: string } = {}
  if (v['name'] !== undefined) patch.name = parseLabelName(v['name'])
  if (v['color'] !== undefined) patch.color = parseColor(v['color'])
  return patch
}

export function parseSnapshotLabel(value: unknown): string {
  return str(value ?? '', LIMITS.snapshotLabel)
}

export function parseSplit(value: unknown): {
  id: number
  beforeJson: string
  afterJson: string
  title: string
} {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  if (typeof v['beforeJson'] !== 'string' || typeof v['afterJson'] !== 'string') {
    throw new AppError('invalid-input')
  }
  return {
    id: parseNodeId(v['id']),
    beforeJson: v['beforeJson'],
    afterJson: v['afterJson'],
    title: parseNodeTitle(v['title'] ?? '')
  }
}
