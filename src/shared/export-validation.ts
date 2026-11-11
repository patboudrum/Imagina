/**
 * Validation des entrées de l'interface pour l'export. Le processus principal ne se fie à rien :
 * toute valeur inconnue prend la valeur par défaut, toute valeur numérique est bornée.
 * Sert aussi à relire les réglages mémorisés par l'interface (qui peuvent être anciens ou abîmés).
 */
import { AppError } from './errors'
import {
  CHAPTER_STYLES,
  DEFAULT_CONTENT,
  DEFAULT_OPTIONS,
  DEFAULT_STYLE,
  EXPORT_FORMATS,
  EXPORT_LIMITS,
  EXPORT_MODES,
  FONT_FAMILIES,
  PAGE_SIZES,
  RUNNING_HEADERS,
  SCENE_SEPARATORS,
  type ExportContent,
  type ExportOptions,
  type ExportScope,
  type ExportStyle,
  type TemplateOptions
} from './export'

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function readContent(value: unknown): ExportContent {
  const raw = record(value)
  const d = DEFAULT_CONTENT
  return {
    titlePage: bool(raw['titlePage'], d.titlePage),
    toc: bool(raw['toc'], d.toc),
    cover: bool(raw['cover'], d.cover),
    synopsis: bool(raw['synopsis'], d.synopsis),
    notes: bool(raw['notes'], d.notes),
    status: bool(raw['status'], d.status),
    sceneNumbers: bool(raw['sceneNumbers'], d.sceneNumbers),
    sceneTitles: bool(raw['sceneTitles'], d.sceneTitles),
    watermark: bool(raw['watermark'], d.watermark)
  }
}

function readStyle(value: unknown): ExportStyle {
  const raw = record(value)
  const d = DEFAULT_STYLE
  return {
    fontFamily: oneOf(raw['fontFamily'], FONT_FAMILIES, d.fontFamily),
    fontSize:
      Math.round(
        num(raw['fontSize'], EXPORT_LIMITS.fontSizeMin, EXPORT_LIMITS.fontSizeMax, d.fontSize) * 2
      ) / 2,
    lineHeight:
      Math.round(
        num(
          raw['lineHeight'],
          EXPORT_LIMITS.lineHeightMin,
          EXPORT_LIMITS.lineHeightMax,
          d.lineHeight
        ) * 20
      ) / 20,
    justify: bool(raw['justify'], d.justify),
    paragraphIndent: bool(raw['paragraphIndent'], d.paragraphIndent),
    pageSize: oneOf(raw['pageSize'], PAGE_SIZES, d.pageSize),
    marginMm: Math.round(
      num(raw['marginMm'], EXPORT_LIMITS.marginMin, EXPORT_LIMITS.marginMax, d.marginMm)
    ),
    pageNumbers: bool(raw['pageNumbers'], d.pageNumbers),
    runningHeader: oneOf(raw['runningHeader'], RUNNING_HEADERS, d.runningHeader),
    chapterStyle: oneOf(raw['chapterStyle'], CHAPTER_STYLES, d.chapterStyle),
    chapterPageBreak: bool(raw['chapterPageBreak'], d.chapterPageBreak),
    sceneSeparator: oneOf(raw['sceneSeparator'], SCENE_SEPARATORS, d.sceneSeparator),
    frenchTypography: bool(raw['frenchTypography'], d.frenchTypography)
  }
}

function readScope(value: unknown): ExportScope {
  const raw = record(value)
  if (raw['kind'] === 'nodes' && Array.isArray(raw['ids'])) {
    const ids = raw['ids']
    if (ids.length > EXPORT_LIMITS.maxScopeIds) throw new AppError('invalid-input')
    const clean = [...new Set(ids.filter((id): id is number => Number.isSafeInteger(id) && id > 0))]
    return { kind: 'nodes', ids: clean }
  }
  return { kind: 'all' }
}

function readStatusIds(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null
  return [
    ...new Set(
      value
        .slice(0, 200)
        // 0 = « sans statut »
        .filter((id): id is number => Number.isSafeInteger(id) && id >= 0)
    )
  ]
}

/** Options d'un modèle (sans périmètre) : tolérante, jamais d'erreur. */
export function readTemplateOptions(value: unknown): TemplateOptions {
  const raw = record(value)
  return {
    format: oneOf(raw['format'], EXPORT_FORMATS, DEFAULT_OPTIONS.format),
    mode: oneOf(raw['mode'], EXPORT_MODES, DEFAULT_OPTIONS.mode),
    content: readContent(raw['content']),
    style: readStyle(raw['style'])
  }
}

/** Options d'un export, relues sans erreur (réglages mémorisés par l'interface). */
export function readExportOptions(value: unknown): ExportOptions {
  const raw = record(value)
  return {
    ...readTemplateOptions(raw),
    scope: readScope(raw['scope']),
    statusIds: readStatusIds(raw['statusIds'])
  }
}

/** Options reçues par IPC : un objet est exigé (le reste est ramené à des valeurs sûres). */
export function parseExportOptions(value: unknown): ExportOptions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  return readExportOptions(value)
}

export function parseTemplateName(value: unknown): string {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const name = value.replace(/\s+/gu, ' ').trim()
  if (name.length === 0 || Array.from(name).length > EXPORT_LIMITS.templateNameChars) {
    throw new AppError('invalid-input')
  }
  return name
}

export function parseTemplateOptions(value: unknown): TemplateOptions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid-input')
  }
  return readTemplateOptions(value)
}

/** Identifiant d'un modèle de l'utilisateur : `user:N`. */
export function parseUserTemplateId(value: unknown): number {
  if (typeof value !== 'string') throw new AppError('invalid-input')
  const match = /^user:([1-9][0-9]{0,9})$/u.exec(value)
  if (!match) throw new AppError('invalid-input')
  return Number(match[1])
}
