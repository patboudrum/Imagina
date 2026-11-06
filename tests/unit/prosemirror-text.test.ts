import { describe, expect, it } from 'vitest'
import {
  countChars,
  countWords,
  docToPlainText,
  isDocJson,
  textToDocJson
} from '@shared/prosemirror-text'
import { canBeChildOf } from '@shared/project'

describe('texte ProseMirror', () => {
  it('extrait le texte avec un saut de ligne par paragraphe', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Il pleuvait.' }] },
        { type: 'paragraph' },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ligne un', marks: [{ type: 'bold' }] },
            { type: 'hardBreak' },
            { type: 'text', text: 'ligne deux' }
          ]
        }
      ]
    })
    expect(docToPlainText(doc)).toBe('Il pleuvait.\n\nLigne un\nligne deux')
  })

  it('gère les blocs imbriqués (citation) sans doubler les sauts de ligne', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'blockquote',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'A' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'B' }] }
          ]
        }
      ]
    })
    expect(docToPlainText(doc)).toBe('A\nB')
  })

  it('retourne une chaîne vide pour un JSON invalide', () => {
    expect(docToPlainText('pas du json')).toBe('')
  })

  it('valide les documents', () => {
    expect(isDocJson('{"type":"doc","content":[]}')).toBe(true)
    expect(isDocJson('{"type":"paragraph"}')).toBe(false)
    expect(isDocJson('xxx')).toBe(false)
    expect(isDocJson(42)).toBe(false)
  })

  it('compte les mots à la française', () => {
    expect(countWords('')).toBe(0)
    expect(countWords("L'homme est là.")).toBe(3)
    expect(countWords('— Bonjour, dit-il.')).toBe(2) // le tiret seul ne compte pas
    expect(countWords('Quoi\u00a0? Rien\u202f!')).toBe(2) // espaces insécables, ponctuation seule ignorée
    expect(countWords('un\ndeux\n\ntrois')).toBe(3)
    expect(countWords('…')).toBe(0)
  })

  it('compte les caractères sans les sauts de ligne', () => {
    expect(countChars('éa\nb')).toBe(3)
    expect(countChars('😀a')).toBe(2)
  })

  it('reconstruit un document depuis du texte brut (aller-retour)', () => {
    const text = 'Premier\n\nTroisième'
    expect(docToPlainText(textToDocJson(text))).toBe(text)
  })
})

describe('hiérarchie du plan', () => {
  it('autorise Partie → Chapitre → Scène', () => {
    expect(canBeChildOf('part', null)).toBe(true)
    expect(canBeChildOf('part', 'part')).toBe(false)
    expect(canBeChildOf('chapter', 'part')).toBe(true)
    expect(canBeChildOf('chapter', null)).toBe(true)
    expect(canBeChildOf('chapter', 'chapter')).toBe(false)
    expect(canBeChildOf('scene', 'chapter')).toBe(true)
    expect(canBeChildOf('scene', null)).toBe(true)
    expect(canBeChildOf('scene', 'part')).toBe(false)
    expect(canBeChildOf('scene', 'scene')).toBe(false)
  })
})
