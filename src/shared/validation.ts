import { AppError } from './errors'
import { isNodeKind, isProjectKind, type NewProjectInput, type NodeKind } from './project'

export const LIMITS = {
  title: 200,
  author: 200,
  genre: 100,
  synopsis: 10_000,
  nodeTitle: 300,
  wordGoal: 10_000_000
} as const

function str(value: unknown, max: number, { required = false } = {}): string {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const trimmed = value.trim()
  if (required && trimmed.length === 0) throw new AppError('invalid-input')
  if (trimmed.length > max) throw new AppError('invalid-input')
  return trimmed
}

function wordGoal(value: unknown): number | null {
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
} {
  if (typeof value !== 'object' || value === null) throw new AppError('invalid-input')
  const v = value as Record<string, unknown>
  if (!isNodeKind(v['kind'])) throw new AppError('invalid-input')
  const parentId = v['parentId'] === null ? null : parseNodeId(v['parentId'])
  return { kind: v['kind'], parentId, title: parseNodeTitle(v['title'] ?? '') }
}
