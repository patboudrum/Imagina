import { describe, expect, it } from 'vitest'
import { analyzeText } from '@shared/text-stats'

describe('analyse du texte', () => {
  it('compte mots, signes, paragraphes et phrases', () => {
    const s = analyzeText(['Il pleut. Elle sort !\nLe vent se lève sur la lande.'])
    expect(s.scenes).toBe(1)
    expect(s.words).toBe(11)
    expect(s.paragraphs).toBe(2)
    expect(s.sentences).toBe(3)
    expect(s.longestSentenceWords).toBe(7)
    expect(s.averageSentenceWords).toBeCloseTo(11 / 3, 1)
    expect(s.charsNoSpaces).toBeLessThan(s.chars)
    expect(s.truncated).toBe(false)
    expect(s.readingMinutes).toBe(1)
  })

  it('est vide pour un texte vide', () => {
    const s = analyzeText([])
    expect(s).toMatchObject({
      words: 0,
      sentences: 0,
      paragraphs: 0,
      averageSentenceWords: 0,
      vocabularyRatio: 0
    })
    expect(s.frequentWords).toEqual([])
  })

  it('liste les mots fréquents sans les mots-outils, accents et casse confondus', () => {
    const s = analyzeText([
      'La forêt dort. Dans la forêt, le Chevalier marche. Le chevalier voit la forêt.'
    ])
    expect(s.frequentWords).toEqual([
      { word: 'forêt', count: 3 },
      { word: 'chevalier', count: 2 }
    ])
  })

  it('coupe les élisions : « l’homme » donne « homme »', () => {
    const s = analyzeText(['L’homme parle. Un homme part. Cet homme revient.'])
    expect(s.frequentWords[0]).toEqual({ word: 'homme', count: 3 })
  })

  it('repère les échos : un mot qui revient à courte distance', () => {
    const text =
      'Le silence pesait. Un silence épais tombait, et le silence gagnait la pièce entière sans bruit.'
    const s = analyzeText([text])
    expect(s.echoes[0]).toMatchObject({ word: 'silence', count: 3, pairs: 2 })
  })

  it('ne compte pas un écho entre deux scènes', () => {
    const s = analyzeText(['Le silence.', 'Le silence.', 'Le silence.'])
    expect(s.echoes).toEqual([])
  })

  it('ne signale pas un mot lointain', () => {
    const filler = Array.from({ length: 80 }, (_, i) => `mot${i}`).join(' ')
    const s = analyzeText([`silence ${filler} silence ${filler} silence`])
    expect(s.echoes).toEqual([])
  })

  it('repère les expressions de trois mots répétées, hors mots-outils seuls', () => {
    const sentence = 'Il regarda au loin. '
    const s = analyzeText([sentence.repeat(3) + 'Il y a il y a il y a.'])
    expect(s.phrases.map((p) => p.phrase)).toContain('regarda au loin')
    expect(s.phrases.map((p) => p.phrase)).not.toContain('il y a')
  })

  it('mesure la richesse du vocabulaire', () => {
    expect(analyzeText(['un un un un']).vocabularyRatio).toBe(0.25)
    expect(analyzeText(['un deux trois quatre']).vocabularyRatio).toBe(1)
  })

  it('analyse en un temps raisonnable un grand texte', () => {
    const paragraph =
      'Le chevalier traversa la forêt sombre, puis il vit la rivière au loin. '.repeat(10)
    const texts = Array.from({ length: 1000 }, () => paragraph)
    const start = Date.now()
    const s = analyzeText(texts)
    expect(s.words).toBeGreaterThan(100_000)
    expect(Date.now() - start).toBeLessThan(5000)
  })
})
