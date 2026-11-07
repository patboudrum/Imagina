import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import {
  parseColor,
  parseCreateNode,
  parseIdList,
  parseIndex,
  parseLabelInput,
  parseLabelPatch,
  parseMetaPatch,
  parseMove,
  parseSplit
} from '@shared/validation'

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : 'autre'
  }
  return undefined
}

describe('validation des entrées du Cartable', () => {
  it('accepte une couleur #rrggbb seulement', () => {
    expect(parseColor('#A1b2C3')).toBe('#a1b2c3')
    for (const bad of ['red', '#fff', '#12345g', 12, null, 'url(x)']) {
      expect(code(() => parseColor(bad))).toBe('invalid-input')
    }
  })

  it('valide un libellé (nom non vide, couleur)', () => {
    expect(parseLabelInput({ name: '  Intrigue ', color: '#112233' })).toEqual({
      name: 'Intrigue',
      color: '#112233'
    })
    expect(code(() => parseLabelInput({ name: '   ', color: '#112233' }))).toBe('invalid-input')
    expect(code(() => parseLabelInput({ name: 'x'.repeat(61), color: '#112233' }))).toBe(
      'invalid-input'
    )
    expect(code(() => parseLabelInput(null))).toBe('invalid-input')
    expect(parseLabelPatch({ color: '#000000' })).toEqual({ color: '#000000' })
    expect(parseLabelPatch({})).toEqual({})
  })

  it('ne retient que les champs de fiche présents et conserve les espaces saisis', () => {
    expect(parseMetaPatch({ pov: 'Jean ', statusId: null })).toEqual({
      pov: 'Jean ',
      statusId: null
    })
    expect(parseMetaPatch({ synopsis: 'a\n\nb', inconnu: 5 })).toEqual({ synopsis: 'a\n\nb' })
    expect(parseMetaPatch({})).toEqual({})
    expect(code(() => parseMetaPatch({ pov: 3 }))).toBe('invalid-input')
    expect(code(() => parseMetaPatch({ synopsis: 'x'.repeat(5001) }))).toBe('invalid-input')
    expect(code(() => parseMetaPatch({ statusId: 0 }))).toBe('invalid-input')
    expect(code(() => parseMetaPatch('x'))).toBe('invalid-input')
  })

  it('valide un déplacement', () => {
    expect(parseMove({ id: 3, parentId: null, index: 0 })).toEqual({
      id: 3,
      parentId: null,
      index: 0
    })
    expect(parseMove({ id: 3, parentId: 2, index: 4 }).parentId).toBe(2)
    for (const bad of [
      { id: 0, parentId: null, index: 0 },
      { id: 3, parentId: -1, index: 0 },
      { id: 3, parentId: null, index: -1 },
      { id: 3, parentId: null, index: 1.5 },
      { id: 3, parentId: undefined, index: 0 },
      null
    ]) {
      expect(code(() => parseMove(bad))).toBe('invalid-input')
    }
  })

  it('valide un rang et une liste d’identifiants (doublons retirés)', () => {
    expect(parseIndex(0)).toBe(0)
    expect(code(() => parseIndex('1'))).toBe('invalid-input')
    expect(parseIdList([3, 1, 3, 2])).toEqual([3, 1, 2])
    expect(code(() => parseIdList('x'))).toBe('invalid-input')
    expect(code(() => parseIdList([1, 'a']))).toBe('invalid-input')
  })

  it('accepte un rang à la création', () => {
    expect(parseCreateNode({ kind: 'scene', parentId: null, title: 'A', index: 2 }).index).toBe(2)
    expect('index' in parseCreateNode({ kind: 'scene', parentId: null, title: 'A' })).toBe(false)
    expect(
      code(() => parseCreateNode({ kind: 'scene', parentId: null, title: 'A', index: -2 }))
    ).toBe('invalid-input')
  })

  it('valide une scission', () => {
    const ok = parseSplit({ id: 4, beforeJson: '{}', afterJson: '{}', title: ' Suite ' })
    expect(ok).toEqual({ id: 4, beforeJson: '{}', afterJson: '{}', title: 'Suite' })
    expect(code(() => parseSplit({ id: 4, beforeJson: 1, afterJson: '{}' }))).toBe('invalid-input')
  })
})
