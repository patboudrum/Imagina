import { AppError } from './errors'
import { parseColor, parseNodeId } from './validation'
import {
  WORLD_LIMITS,
  type CategoryPatch,
  type CustomField,
  type EntityPatch,
  type Question,
  type TimelineEvent
} from './world'

/** Validation des entrées du Monde reçues de l'interface (le processus principal ne fait confiance à rien). */

function obj(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  return value as Record<string, unknown>
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new AppError('invalid-input')
  return value
}

function trimmed(value: unknown, max: number): string {
  const clean = text(value, max * 2).trim()
  if (clean.length === 0 || clean.length > max) throw new AppError('invalid-input')
  return clean
}

function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new AppError('invalid-input')
  return value
}

function stringMap(value: unknown, max: number): Record<string, string> {
  const source = obj(value)
  const out: Record<string, string> = {}
  const keys = Object.keys(source)
  if (keys.length > 200) throw new AppError('invalid-input')
  for (const key of keys) {
    if (key.length > 50) throw new AppError('invalid-input')
    out[key] = text(source[key], max)
  }
  return out
}

function custom(value: unknown): CustomField[] {
  return list(value, WORLD_LIMITS.maxCustom).map((item) => {
    const v = obj(item)
    return {
      label: text(v['label'], WORLD_LIMITS.customLabel),
      value: text(v['value'], WORLD_LIMITS.customValue)
    }
  })
}

function timeline(value: unknown): TimelineEvent[] {
  return list(value, WORLD_LIMITS.maxTimeline).map((item) => {
    const v = obj(item)
    return {
      when: text(v['when'], WORLD_LIMITS.timelineWhen),
      what: text(v['what'], WORLD_LIMITS.timelineWhat)
    }
  })
}

function questions(value: unknown): Question[] {
  return list(value, WORLD_LIMITS.maxQuestions).map((item) => {
    const v = obj(item)
    const id = text(v['id'], 20)
    if (!/^q\d{1,6}$/u.test(id)) throw new AppError('invalid-input')
    return { id, label: trimmed(v['label'], WORLD_LIMITS.questionLabel) }
  })
}

export function parseCategoryInput(value: unknown): {
  name: string
  singular: string
  color: string
} {
  const v = obj(value)
  const name = trimmed(v['name'], WORLD_LIMITS.categoryName)
  return {
    name,
    singular:
      v['singular'] === undefined || v['singular'] === ''
        ? name
        : trimmed(v['singular'], WORLD_LIMITS.categoryName),
    color: parseColor(v['color'])
  }
}

export function parseCategoryPatch(value: unknown): CategoryPatch {
  const v = obj(value)
  const patch: CategoryPatch = {}
  if (v['name'] !== undefined) patch.name = trimmed(v['name'], WORLD_LIMITS.categoryName)
  if (v['singular'] !== undefined) {
    patch.singular = trimmed(v['singular'], WORLD_LIMITS.categoryName)
  }
  if (v['color'] !== undefined) patch.color = parseColor(v['color'])
  if (v['questions'] !== undefined) patch.questions = questions(v['questions'])
  return patch
}

export function parseEntityCreate(value: unknown): {
  categoryId: number
  name: string
  parentId: number | null
} {
  const v = obj(value)
  return {
    categoryId: parseNodeId(v['categoryId']),
    name: trimmed(v['name'], WORLD_LIMITS.name),
    parentId:
      v['parentId'] === null || v['parentId'] === undefined ? null : parseNodeId(v['parentId'])
  }
}

/** Seuls les champs présents sont retenus. Les clés de champ sont revérifiées selon la catégorie. */
export function parseEntityPatch(value: unknown): EntityPatch {
  const v = obj(value)
  const patch: EntityPatch = {}
  if (v['name'] !== undefined) patch.name = trimmed(v['name'], WORLD_LIMITS.name)
  if (v['aliases'] !== undefined) {
    patch.aliases = list(v['aliases'], WORLD_LIMITS.maxAliases * 2).map((a) =>
      text(a, WORLD_LIMITS.alias)
    )
  }
  if (v['summary'] !== undefined) patch.summary = text(v['summary'], WORLD_LIMITS.summary)
  if (v['parentId'] !== undefined) {
    patch.parentId = v['parentId'] === null ? null : parseNodeId(v['parentId'])
  }
  if (v['detect'] !== undefined) {
    if (typeof v['detect'] !== 'boolean') throw new AppError('invalid-input')
    patch.detect = v['detect']
  }
  if (v['fields'] !== undefined) patch.fields = stringMap(v['fields'], WORLD_LIMITS.fieldText)
  if (v['answers'] !== undefined) patch.answers = stringMap(v['answers'], WORLD_LIMITS.answerText)
  if (v['custom'] !== undefined) patch.custom = custom(v['custom'])
  if (v['timeline'] !== undefined) patch.timeline = timeline(v['timeline'])
  if (v['notes'] !== undefined) patch.notes = text(v['notes'], WORLD_LIMITS.notes)
  return patch
}

export function parseRelationInput(value: unknown): {
  fromId: number
  toId: number
  label: string
} {
  const v = obj(value)
  return {
    fromId: parseNodeId(v['fromId']),
    toId: parseNodeId(v['toId']),
    label: parseRelationLabel(v['label'])
  }
}

export function parseRelationLabel(value: unknown): string {
  return text(value ?? '', WORLD_LIMITS.relationLabel).trim()
}

export function parsePresence(value: unknown): {
  nodeId: number
  entityId: number
  present: boolean
} {
  const v = obj(value)
  if (typeof v['present'] !== 'boolean') throw new AppError('invalid-input')
  return {
    nodeId: parseNodeId(v['nodeId']),
    entityId: parseNodeId(v['entityId']),
    present: v['present']
  }
}
