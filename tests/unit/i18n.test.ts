import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import fr from '@renderer/i18n/fr.json'
import { ERROR_CODES } from '@shared/errors'
import { SECTION_IDS } from '@shared/sections'

function flatten(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null
      ? flatten(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`]
  )
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

describe('i18n (français)', () => {
  const keys = new Set(flatten(fr))
  // Clés pluriel : « status.words » et « status.words_other » comptent pour une.
  const has = (key: string): boolean => keys.has(key) || keys.has(`${key}_other`)

  it("toutes les clés t('…') littérales du code existent dans fr.json", () => {
    const missing: string[] = []
    for (const file of sourceFiles(join(process.cwd(), 'src/renderer/src'))) {
      const content = readFileSync(file, 'utf8')
      for (const m of content.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        const key = m[1] as string
        if (!has(key)) missing.push(`${file}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('chaque section possède ses libellés', () => {
    for (const id of SECTION_IDS) {
      expect(has(`nav.${id}`)).toBe(true)
      for (const field of ['title', 'emptyTitle', 'emptyText', 'navTitle']) {
        expect(has(`sections.${id}.${field}`)).toBe(true)
      }
    }
  })
})

describe('i18n : familles de clés construites dynamiquement', () => {
  const keys = new Set(flatten(fr))
  const has = (key: string): boolean => keys.has(key) || keys.has(`${key}_other`)

  it('couvre les modes, types, regroupements et motifs d’instantané', () => {
    const wanted = [
      ...['write', 'cards', 'outline', 'manuscript'].flatMap((v) => [
        `views.${v}`,
        `views.${v}Hint`,
        `palette.view${v.charAt(0).toUpperCase()}${v.slice(1)}`
      ]),
      ...['part', 'chapter', 'scene'].flatMap((k) => [
        `outline.kind.${k}`,
        `outline.default.${k}`,
        `cards.add.${k}`,
        `palette.add${k.charAt(0).toUpperCase()}${k.slice(1)}`
      ]),
      ...['none', 'status', 'tag', 'pov', 'location'].map((g) => `filters.group.${g}`),
      ...['status', 'tag', 'pov', 'location'].map((g) => `filters.none.${g}`),
      ...['manual', 'before-restore', 'before-merge', 'before-split'].map(
        (r) => `snapshots.reason.${r}`
      ),
      'goals.scene',
      'goals.chapter',
      'goals.part'
    ]
    expect(wanted.filter((k) => !has(k))).toEqual([])
  })

  it('couvre les gestionnaires de statuts et d’étiquettes', () => {
    for (const prefix of ['statusManager', 'tagManager']) {
      for (const field of [
        'title',
        'hint',
        'newPlaceholder',
        'usage',
        'deleteTitle',
        'deleteText'
      ]) {
        expect(has(`${prefix}.${field}`), `${prefix}.${field}`).toBe(true)
      }
    }
  })

  it('couvre les erreurs et les libellés de l’aide à l’écriture (IA)', () => {
    const wanted = [
      ...['too-long', 'empty', 'empty-source', 'stale'].map((c) => `ai.assist.error.${c}`),
      ...['titleRephrase', 'titleDescribe', 'sourceRephrase', 'sourceDescribe'].map(
        (k) => `ai.assist.${k}`
      ),
      'notices.aiNoScene',
      'notices.aiSelectText',
      'notices.aiApplied',
      'palette.aiRephrase',
      'palette.aiDescribe'
    ]
    expect(wanted.filter((k) => !has(k))).toEqual([])
  })

  it('traduit tous les codes d’erreur', () => {
    for (const code of ERROR_CODES) expect(has(`errors.${code}`), code).toBe(true)
  })
})
