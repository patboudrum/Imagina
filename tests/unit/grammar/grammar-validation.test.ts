import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { dictionaryTokens, MAX_CHECK_ITEMS, normalizeDictionaryWord } from '@shared/grammar'
import {
  parseBoolean,
  parseCheckItems,
  parseDictionaryWord,
  parseOptions,
  parseRuleId,
  parseSuggestWord
} from '@shared/grammar-validation'

describe('validation des entrées de la correction', () => {
  it('accepte des paragraphes valides', () => {
    expect(
      parseCheckItems([
        { key: 'k1', text: 'Bonjour' },
        { key: 'k2', text: '' }
      ])
    ).toHaveLength(2)
  })

  it.each([
    ['pas un tableau', 'x'],
    ['élément nul', [null]],
    ['clé vide', [{ key: '', text: 'x' }]],
    ['clé numérique', [{ key: 1, text: 'x' }]],
    ['texte manquant', [{ key: 'a' }]],
    ['clé démesurée', [{ key: 'k'.repeat(101), text: 'x' }]],
    [
      'trop d’éléments',
      Array.from({ length: MAX_CHECK_ITEMS + 1 }, (_, i) => ({ key: `${i}`, text: '' }))
    ],
    [
      'volume total excessif',
      Array.from({ length: 30 }, (_, i) => ({ key: `${i}`, text: 'x'.repeat(19_000) }))
    ]
  ])('refuse : %s', (_name, value) => {
    expect(() => parseCheckItems(value)).toThrow(AppError)
  })

  it('nettoie un mot du dictionnaire', () => {
    expect(parseDictionaryWord('  Anne \n de  Bretagne ')).toBe('Anne de Bretagne')
    expect(() => parseDictionaryWord('')).toThrow(AppError)
    expect(() => parseDictionaryWord(42)).toThrow(AppError)
    expect(() => parseDictionaryWord('x'.repeat(101))).toThrow(AppError)
  })

  it('valide les réglages de catégories', () => {
    expect(parseOptions({ conj: false })).toEqual({ conj: false })
    for (const bad of [null, [], 'x', { conj: 'oui' }, { conj: 1 }]) {
      expect(() => parseOptions(bad)).toThrow(AppError)
    }
  })

  it('valide identifiants de règle, mots à suggérer et booléens', () => {
    expect(parseRuleId('g2__conj_je__b2_a1_1')).toBe('g2__conj_je__b2_a1_1')
    expect(() => parseRuleId('')).toThrow(AppError)
    expect(() => parseRuleId('r'.repeat(201))).toThrow(AppError)
    expect(parseSuggestWord('apele')).toBe('apele')
    expect(() => parseSuggestWord('  ')).toThrow(AppError)
    expect(parseBoolean(false)).toBe(false)
    expect(() => parseBoolean('oui')).toThrow(AppError)
  })
})

describe('mots du dictionnaire', () => {
  it('normalise les espaces et les caractères de contrôle', () => {
    expect(normalizeDictionaryWord(' a\u0000b \t c ')).toBe('a b c')
  })

  it('découpe une expression en mots utilisables', () => {
    expect(dictionaryTokens('Anne de Bretagne')).toEqual(['Anne', 'de', 'Bretagne'])
    expect(dictionaryTokens('Jean-Pierre')).toEqual(['Jean-Pierre'])
    expect(dictionaryTokens('« Zarvolk », 12')).toEqual(['Zarvolk'])
    expect(dictionaryTokens('Zarvolk Zarvolk')).toEqual(['Zarvolk'])
    expect(dictionaryTokens('123 !!!')).toEqual([])
  })
})
