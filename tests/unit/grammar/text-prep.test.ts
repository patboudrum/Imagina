// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { prepareText } from '../../../src/main/grammar/text-prep'

describe('prepareText', () => {
  it('ne modifie pas un texte déjà normalisé', () => {
    const prepared = prepareText('Bonjour le monde')
    expect(prepared.text).toBe('Bonjour le monde')
    expect(prepared.toOriginalStart(8)).toBe(8)
    expect(prepared.toOriginalEnd(10)).toBe(10)
  })

  it('retire les traits d’union conditionnels et recale les positions', () => {
    const original = 'ab­cd ef'
    const prepared = prepareText(original)
    expect(prepared.text).toBe('abcd ef')
    // « ef » est en 5..7 dans le texte préparé, 6..8 dans l'original.
    expect(prepared.toOriginalStart(5)).toBe(6)
    expect(prepared.toOriginalEnd(7)).toBe(8)
    // « abcd » couvre tout le mot d'origine, trait d'union compris.
    expect(original.slice(prepared.toOriginalStart(0), prepared.toOriginalEnd(4))).toBe('ab­cd')
  })

  it('compose les caractères décomposés et recale les positions', () => {
    const original = 'été fini'
    const prepared = prepareText(original)
    expect(prepared.text).toBe('été fini')
    expect(original.slice(prepared.toOriginalStart(0), prepared.toOriginalEnd(3))).toBe('été')
    expect(original.slice(prepared.toOriginalStart(4), prepared.toOriginalEnd(8))).toBe('fini')
  })

  it('reste sûr sur des bornes hors limites', () => {
    const prepared = prepareText('a­b')
    expect(prepared.toOriginalStart(-5)).toBe(0)
    expect(prepared.toOriginalEnd(0)).toBe(0)
    expect(prepared.toOriginalEnd(99)).toBe(3)
    expect(prepareText('­').toOriginalStart(0)).toBe(0)
  })
})
