import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { countMentionLinks } from '@shared/prosemirror-text'
import {
  buildDetector,
  cleanName,
  countMatches,
  detectionTerms,
  matchMentionCandidates
} from '@shared/world'
import {
  parseCategoryInput,
  parseCategoryPatch,
  parseEntityCreate,
  parseEntityPatch,
  parsePresence,
  parseRelationInput
} from '@shared/world-validation'

const count = (terms: string[], text: string): number => countMatches(buildDetector(terms), text)

describe('détection des noms dans le texte', () => {
  it('mot entier, casse respectée', () => {
    expect(count(['Marc'], 'Marc parle à Marcel. marc, MARC, Marc!')).toBe(2)
    expect(count(['Rose'], 'Une rose, Rose, Roses')).toBe(1)
  })

  it('reconnaît les élisions et les apostrophes courbes ou droites', () => {
    expect(count(['Aldéran'], "le fils d’Aldéran, l'ombre d'Aldéran")).toBe(2)
    expect(count(['Jeanne d’Arc'], "Jeanne d'Arc et Jeanne d’Arc")).toBe(2)
  })

  it('accepte une espace insécable dans un nom composé', () => {
    expect(count(['Anne de Bretagne'], 'Anne de Bretagne')).toBe(1)
  })

  it('échappe les caractères spéciaux', () => {
    expect(count(['M. (Dupont)'], 'Voici M. (Dupont) et M Xdupont')).toBe(1)
  })

  it('préfère le terme le plus long', () => {
    expect(count(['Anne', 'Anne de Bretagne'], 'Anne de Bretagne')).toBe(1)
  })

  it('ignore les termes trop courts et les doublons', () => {
    expect(detectionTerms('A', ['A', 'Al', 'Al', ' Al '])).toEqual(['Al'])
    expect(buildDetector([])).toBeNull()
    expect(countMatches(null, 'texte')).toBe(0)
  })

  it('cleanName normalise les espaces', () => {
    expect(cleanName('  Anne \n de   Bretagne ')).toBe('Anne de Bretagne')
  })
})

describe('liens @ dans un document', () => {
  const link = (text: string, id: number, extra: object[] = []): object => ({
    type: 'text',
    text,
    marks: [...extra, { type: 'mention', attrs: { entityId: id } }]
  })

  it('compte un lien par passage, même coupé par une mise en forme', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            link('Ald', 3),
            link('éran', 3, [{ type: 'bold' }]),
            { type: 'text', text: ' et ' },
            link('Marc', 4),
            link('Aldéran', 3)
          ]
        },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [link('Aldéran', 3)] }] }
      ]
    })
    const counts = countMentionLinks(doc)
    expect(counts.get(3)).toBe(3)
    expect(counts.get(4)).toBe(1)
  })

  it('ignore les identifiants invalides et un JSON illisible', () => {
    expect(countMentionLinks('pas du json').size).toBe(0)
    const bad = JSON.stringify({
      type: 'doc',
      content: [{ type: 'paragraph', content: [link('x', -1), link('y', 1.5)] }]
    })
    expect(countMentionLinks(bad).size).toBe(0)
  })
})

describe('suggestions de mention', () => {
  const entities = [
    { id: 1, categoryId: 1, name: 'Aldéran', aliases: ['le comte'], trashed: false },
    { id: 2, categoryId: 1, name: 'Marc', aliases: [], trashed: false },
    { id: 3, categoryId: 2, name: 'Port-Aldéran', aliases: [], trashed: false },
    { id: 4, categoryId: 1, name: 'Alix', aliases: [], trashed: true }
  ]

  it('commence par ceux qui commencent par la saisie, sans accents ni casse', () => {
    const found = matchMentionCandidates(entities, 'alde')
    expect(found.map((c) => c.entityId)).toEqual([1, 3])
  })

  it('propose le surnom reconnu avec le nom de la fiche', () => {
    const [first] = matchMentionCandidates(entities, 'le co')
    expect(first).toMatchObject({ entityId: 1, text: 'le comte', name: 'Aldéran' })
  })

  it('exclut la corbeille ; une saisie vide liste tout, limité', () => {
    expect(matchMentionCandidates(entities, '').map((c) => c.entityId)).toEqual([1, 2, 3])
    expect(matchMentionCandidates(entities, '', 2)).toHaveLength(2)
    expect(matchMentionCandidates(entities, 'zzz')).toEqual([])
  })
})

describe('validation des entrées du Monde', () => {
  const code = (fn: () => unknown): string | null => {
    try {
      fn()
    } catch (e) {
      return e instanceof AppError ? e.code : 'other'
    }
    return null
  }

  it('catégorie : nom requis, couleur #rrggbb, singulier par défaut', () => {
    expect(parseCategoryInput({ name: ' Créatures ', color: '#AABBCC' })).toEqual({
      name: 'Créatures',
      singular: 'Créatures',
      color: '#aabbcc'
    })
    expect(code(() => parseCategoryInput({ name: '', color: '#aabbcc' }))).toBe('invalid-input')
    expect(code(() => parseCategoryInput({ name: 'x', color: 'rouge' }))).toBe('invalid-input')
    expect(code(() => parseCategoryPatch({ questions: [{ id: 'abc', label: 'x' }] }))).toBe(
      'invalid-input'
    )
    expect(parseCategoryPatch({ questions: [{ id: 'q3', label: ' Quoi ? ' }] }).questions).toEqual([
      { id: 'q3', label: 'Quoi ?' }
    ])
  })

  it('fiche : champs reconnus seulement, types stricts', () => {
    expect(parseEntityCreate({ categoryId: 2, name: 'Marc' })).toEqual({
      categoryId: 2,
      name: 'Marc',
      parentId: null
    })
    expect(code(() => parseEntityCreate({ categoryId: 0, name: 'x' }))).toBe('invalid-input')
    expect(parseEntityPatch({ fields: { age: '30' }, detect: false, parentId: null })).toEqual({
      fields: { age: '30' },
      detect: false,
      parentId: null
    })
    expect(code(() => parseEntityPatch({ detect: 'oui' }))).toBe('invalid-input')
    expect(code(() => parseEntityPatch({ fields: { age: 3 } }))).toBe('invalid-input')
    expect(code(() => parseEntityPatch({ custom: [{ label: 'a' }] }))).toBe('invalid-input')
    expect(code(() => parseEntityPatch({ timeline: 'x' }))).toBe('invalid-input')
    expect(code(() => parseEntityPatch({ name: 'x'.repeat(500) }))).toBe('invalid-input')
    expect(code(() => parseEntityPatch(null))).toBe('invalid-input')
  })

  it('relations et présence', () => {
    expect(parseRelationInput({ fromId: 1, toId: 2, label: ' amie ' })).toEqual({
      fromId: 1,
      toId: 2,
      label: 'amie'
    })
    expect(code(() => parseRelationInput({ fromId: 1, toId: 'x', label: '' }))).toBe(
      'invalid-input'
    )
    expect(parsePresence({ nodeId: 1, entityId: 2, present: true }).present).toBe(true)
    expect(code(() => parsePresence({ nodeId: 1, entityId: 2, present: 1 }))).toBe('invalid-input')
  })
})
