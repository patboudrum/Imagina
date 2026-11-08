import { describe, expect, it } from 'vitest'
import { sentenceAt, splitSentences } from '@renderer/lib/sentences'

/** Phrases découpées, espaces finales comprises. */
const split = (text: string): string[] =>
  splitSentences(text).map((r) => text.slice(r.start, r.end))

describe('découpage en phrases', () => {
  it('coupe après . ! ? … quand une majuscule suit', () => {
    expect(split('Il pleut. Elle sort ! Vraiment ? Oui… Peut-être.')).toEqual([
      'Il pleut. ',
      'Elle sort ! ',
      'Vraiment ? ',
      'Oui… ',
      'Peut-être.'
    ])
  })

  it('ne coupe pas avant une minuscule (incise de dialogue)', () => {
    expect(split('« Vraiment ? dit-il. Tu es sûr ? » Elle hocha la tête.')).toEqual([
      '« Vraiment ? dit-il. ',
      'Tu es sûr ? » ',
      'Elle hocha la tête.'
    ])
  })

  it('garde les guillemets fermants avec leur phrase', () => {
    expect(split('Il dit « Viens. » Elle vint.')).toEqual(['Il dit « Viens. » ', 'Elle vint.'])
    // Typographie française : espace insécable avant le guillemet fermant.
    expect(split('Il dit «\u202fViens.\u202f» Elle vint.')).toEqual([
      'Il dit «\u202fViens.\u202f» ',
      'Elle vint.'
    ])
  })

  it('ignore les abréviations, initiales et nombres décimaux', () => {
    expect(split('M. Durand est là. Mme Roux aussi.')).toEqual([
      'M. Durand est là. ',
      'Mme Roux aussi.'
    ])
    expect(split('J. R. R. Tolkien écrivit. Il pesait 3.5 kg. Fin.')).toEqual([
      'J. R. R. Tolkien écrivit. ',
      'Il pesait 3.5 kg. ',
      'Fin.'
    ])
  })

  it('traite les points de suspension et les séries de ponctuation comme une seule fin', () => {
    expect(split('Quoi ?! Non... Si.')).toEqual(['Quoi ?! ', 'Non... ', 'Si.'])
  })

  it('reconnaît un tiret de dialogue comme début de phrase, y compris après une espace insécable', () => {
    expect(split('Il se tut. — Et alors ?')).toEqual(['Il se tut. ', '— Et alors ?'])
  })

  it('couvre tout le texte sans trou ni chevauchement', () => {
    const text = 'Un. Deux ! Trois ? Quatre… Cinq'
    const ranges = splitSentences(text)
    expect(ranges[0]?.start).toBe(0)
    expect(ranges.at(-1)?.end).toBe(text.length)
    ranges.slice(1).forEach((r, i) => expect(r.start).toBe(ranges[i]?.end))
  })

  it('accepte un texte vide ou sans ponctuation', () => {
    expect(splitSentences('')).toEqual([{ start: 0, end: 0 }])
    expect(split('Pas de fin')).toEqual(['Pas de fin'])
  })
})

describe('phrase du curseur', () => {
  const text = 'Un. Deux. Trois.'
  const ranges = splitSentences(text)

  it('choisit la phrase qui contient le curseur', () => {
    expect(sentenceAt(ranges, 1)).toEqual(ranges[0])
    expect(sentenceAt(ranges, 5)).toEqual(ranges[1])
  })

  it('passe à la suivante dès que l’espace est tapée', () => {
    expect(sentenceAt(ranges, 3)).toEqual(ranges[0]) // juste après le point
    expect(sentenceAt(ranges, 4)).toEqual(ranges[1]) // après l’espace
  })

  it('retient la dernière phrase en fin de texte', () => {
    expect(sentenceAt(ranges, text.length)).toEqual(ranges[2])
    expect(sentenceAt([], 3)).toEqual({ start: 0, end: 0 })
  })
})
