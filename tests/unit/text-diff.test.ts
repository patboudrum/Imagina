import { describe, expect, it } from 'vitest'
import {
  diffParagraphs,
  diffSequences,
  docToParagraphs,
  splitWords,
  summarizeDiff
} from '@shared/text-diff'

describe('diffSequences', () => {
  it('reconnaît les suites identiques', () => {
    expect(diffSequences(['a', 'b'], ['a', 'b']).every((o) => o.kind === 'same')).toBe(true)
  })

  it('trouve ajouts et retraits', () => {
    const ops = diffSequences(['a', 'b', 'c'], ['a', 'x', 'c'])
    expect(ops.map((o) => `${o.kind}:${o.value}`)).toEqual([
      'same:a',
      'remove:b',
      'add:x',
      'same:c'
    ])
  })

  it('gère le vide', () => {
    expect(diffSequences([], ['a']).map((o) => o.kind)).toEqual(['add'])
    expect(diffSequences(['a'], []).map((o) => o.kind)).toEqual(['remove'])
    expect(diffSequences([], [])).toEqual([])
  })

  it('reste correct sur un texte long (début et fin communs ignorés de l’alignement)', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `p${i}`)
    const b = [...a]
    b[1500] = 'modifié'
    const ops = diffSequences(a, b)
    expect(ops.filter((o) => o.kind !== 'same')).toHaveLength(2)
  })

  it('applique les opérations : on retrouve le texte d’arrivée', () => {
    const a = ['un', 'deux', 'trois', 'quatre']
    const b = ['zéro', 'un', 'trois', 'cinq', 'quatre']
    const ops = diffSequences(a, b)
    expect(ops.filter((o) => o.kind !== 'remove').map((o) => o.value)).toEqual(b)
    expect(ops.filter((o) => o.kind !== 'add').map((o) => o.value)).toEqual(a)
  })
})

describe('diffParagraphs', () => {
  it('extrait les paragraphes d’un document', () => {
    const json = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'un' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'deux' }] }
      ]
    })
    expect(docToParagraphs(json)).toEqual(['un', 'deux'])
    expect(docToParagraphs('{"type":"doc","content":[{"type":"paragraph"}]}')).toEqual([])
  })

  it('découpe en mots sans perdre un caractère', () => {
    const text = 'Il  pleuvait, ce soir.'
    expect(splitWords(text).join('')).toBe(text)
  })

  it('apparie une modification et marque les mots changés', () => {
    const diff = diffParagraphs(['Il pleuvait sur Aval.'], ['Il neigeait sur Aval.'])
    expect(diff).toHaveLength(1)
    const [line] = diff
    expect(line?.kind).toBe('change')
    const marks = line?.words?.filter((w) => w.kind !== 'same').map((w) => `${w.kind}:${w.value}`)
    expect(marks).toEqual(['remove:pleuvait', 'add:neigeait'])
  })

  it('distingue paragraphes ajoutés, retirés et inchangés', () => {
    const diff = diffParagraphs(['a', 'b', 'c'], ['a', 'c', 'd'])
    expect(diff.map((d) => d.kind)).toEqual(['same', 'remove', 'same', 'add'])
    expect(summarizeDiff(diff)).toEqual({ added: 1, removed: 1 })
  })

  it('compte une modification comme un ajout et un retrait', () => {
    expect(summarizeDiff(diffParagraphs(['a b'], ['a c']))).toEqual({ added: 1, removed: 1 })
    expect(summarizeDiff(diffParagraphs(['a'], ['a']))).toEqual({ added: 0, removed: 0 })
  })
})
