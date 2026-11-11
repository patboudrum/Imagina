import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import {
  BUILTIN_TEMPLATES,
  DEFAULT_OPTIONS,
  DRAFT_STYLE,
  effectiveOptions,
  optionsToTemplate,
  previewWidthPx,
  templateToOptions
} from '@shared/export'
import {
  parseExportOptions,
  parseTemplateName,
  parseUserTemplateId,
  readExportOptions,
  readTemplateOptions
} from '@shared/export-validation'
import { styleFields, supportsCover } from '@renderer/features/export/export-fields'
import {
  checkState,
  scenesUnder,
  selectedScenes,
  withScenes
} from '@renderer/features/export/scope'
import { makeNode } from './fixtures'

describe('validation des options d’export', () => {
  it('ramène toute valeur inconnue ou hors limites à une valeur sûre', () => {
    const options = readExportOptions({
      format: 'exe',
      mode: 'final',
      statusIds: [1, -3, 'x', 0, 1.5],
      scope: { kind: 'nodes', ids: [4, 4, -1, 'a', 9] },
      content: { toc: 'oui', titlePage: false },
      style: { fontSize: 400, lineHeight: 0, marginMm: -5, pageSize: 'B7', fontFamily: 'comic' }
    })
    expect(options.format).toBe(DEFAULT_OPTIONS.format)
    expect(options.statusIds).toEqual([1, 0])
    expect(options.scope).toEqual({ kind: 'nodes', ids: [4, 9] })
    expect(options.content.toc).toBe(DEFAULT_OPTIONS.content.toc)
    expect(options.content.titlePage).toBe(false)
    expect(options.style).toMatchObject({
      fontSize: 18,
      lineHeight: 1,
      marginMm: 10,
      pageSize: 'A4',
      fontFamily: 'serif'
    })
  })

  it('refuse ce qui n’est pas un objet, et un périmètre démesuré', () => {
    for (const bad of [null, 'x', 3, [], undefined]) {
      expect(() => parseExportOptions(bad)).toThrow(AppError)
    }
    expect(() =>
      parseExportOptions({
        scope: { kind: 'nodes', ids: Array.from({ length: 20_001 }, (_, i) => i + 1) }
      })
    ).toThrow(AppError)
  })

  it('relit des options enregistrées sans rien perdre (aller-retour)', () => {
    for (const tpl of BUILTIN_TEMPLATES) {
      expect(readTemplateOptions(JSON.parse(JSON.stringify(tpl.options)))).toEqual(tpl.options)
    }
  })

  it('valide le nom et l’identifiant d’un modèle', () => {
    expect(parseTemplateName('  Mon   livre ')).toBe('Mon livre')
    expect(() => parseTemplateName('   ')).toThrow(AppError)
    expect(() => parseTemplateName('x'.repeat(61))).toThrow(AppError)
    expect(() => parseTemplateName(7)).toThrow(AppError)
    expect(parseUserTemplateId('user:12')).toBe(12)
    for (const bad of ['builtin:plain', 'user:0', 'user:-1', 'user:1;DROP', 12, '']) {
      expect(() => parseUserTemplateId(bad)).toThrow(AppError)
    }
  })
})

describe('modes brouillon et final', () => {
  const draft = {
    ...DEFAULT_OPTIONS,
    mode: 'draft' as const,
    style: { ...DEFAULT_OPTIONS.style, fontSize: 16, justify: true, pageSize: 'A5' as const }
  }

  it('le brouillon impose une mise en forme simple, mais garde la taille de page', () => {
    const e = effectiveOptions(draft)
    expect(e.style).toMatchObject({ ...DRAFT_STYLE, pageSize: 'A5' })
    expect(e.style.justify).toBe(false)
  })

  it('le final ne contient jamais de synopsis, de notes, de statuts ni de filigrane', () => {
    const e = effectiveOptions({
      ...DEFAULT_OPTIONS,
      content: {
        ...DEFAULT_OPTIONS.content,
        synopsis: true,
        notes: true,
        status: true,
        sceneNumbers: true,
        sceneTitles: true,
        watermark: true,
        toc: true
      }
    })
    expect(e.content).toMatchObject({
      synopsis: false,
      notes: false,
      status: false,
      sceneNumbers: false,
      sceneTitles: false,
      watermark: false,
      toc: true
    })
  })

  it('un modèle ne retient pas le périmètre ; l’appliquer garde celui du moment', () => {
    const tpl = optionsToTemplate({
      ...DEFAULT_OPTIONS,
      scope: { kind: 'nodes', ids: [1] },
      statusIds: [2]
    })
    expect(tpl).not.toHaveProperty('scope')
    expect(tpl).not.toHaveProperty('statusIds')
    expect(templateToOptions(tpl, { kind: 'nodes', ids: [5] }, null).scope).toEqual({
      kind: 'nodes',
      ids: [5]
    })
  })

  it('la largeur d’aperçu suit le format de page des formats paginés', () => {
    expect(
      previewWidthPx({ format: 'pdf', style: { ...DEFAULT_OPTIONS.style, pageSize: 'A4' } })
    ).toBe(794 + 32)
    expect(
      previewWidthPx({ format: 'pdf', style: { ...DEFAULT_OPTIONS.style, pageSize: 'A5' } })
    ).toBeLessThan(794)
    expect(previewWidthPx({ format: 'epub', style: DEFAULT_OPTIONS.style })).toBe(672)
  })
})

describe('réglages proposés selon le format et le mode', () => {
  it('ne propose que ce qui a un effet', () => {
    expect(styleFields('pdf', 'final')).toContain('pageNumbers')
    expect(styleFields('docx', 'final')).toContain('runningHeader')
    expect(styleFields('epub', 'final')).not.toContain('pageSize')
    expect(styleFields('epub', 'final')).not.toContain('marginMm')
    expect(styleFields('txt', 'final')).toEqual([
      'chapterStyle',
      'sceneSeparator',
      'frenchTypography'
    ])
    expect(styleFields('pdf', 'draft')).toEqual(['pageSize'])
    expect(styleFields('txt', 'draft')).toEqual([])
    expect(supportsCover('epub')).toBe(true)
    expect(supportsCover('md')).toBe(false)
  })
})

describe('périmètre de l’export (sélection)', () => {
  // Partie 1 > Chapitre 2 > scènes 3, 4 ; scène racine 5 ; chapitre 6 à la corbeille (scène 7).
  const nodes = [
    makeNode(1, 'part', null, 0),
    makeNode(2, 'chapter', 1, 0),
    makeNode(3, 'scene', 2, 0),
    makeNode(4, 'scene', 2, 1),
    makeNode(5, 'scene', null, 1),
    makeNode(6, 'chapter', null, 2, { trashed: true }),
    makeNode(7, 'scene', 6, 0, { trashed: true })
  ]

  it('les scènes d’un élément, corbeille exclue', () => {
    expect(scenesUnder(nodes, 1)).toEqual([3, 4])
    expect(scenesUnder(nodes, 5)).toEqual([5])
    expect(scenesUnder(nodes, 6)).toEqual([])
  })

  it('« tout » retient toutes les scènes vivantes ; un conteneur retient ce qu’il contient', () => {
    expect([...selectedScenes(nodes, { kind: 'all' })].sort()).toEqual([3, 4, 5])
    expect([...selectedScenes(nodes, { kind: 'nodes', ids: [2] })].sort()).toEqual([3, 4])
  })

  it('cocher / décocher une scène dans un chapitre choisi se ramène à des scènes', () => {
    const off = withScenes(nodes, { kind: 'nodes', ids: [2] }, [3], false)
    expect(off).toEqual({ kind: 'nodes', ids: [4] })
    expect(checkState(nodes, off, 2)).toBe('partial')
    expect(checkState(nodes, off, 4)).toBe('on')
    expect(checkState(nodes, off, 3)).toBe('off')
    const all = withScenes(nodes, off, [3], true)
    expect(checkState(nodes, all, 1)).toBe('on')
    expect(checkState(nodes, { kind: 'nodes', ids: [] }, 1)).toBe('off')
  })
})
