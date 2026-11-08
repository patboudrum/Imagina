// @vitest-environment node
import { resolve } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { GRAMMAR_OPTIONS } from '@shared/grammar'
import { GrammalecteEngine } from '../../../src/main/grammar/engine'

let engine: GrammalecteEngine

beforeAll(() => {
  engine = GrammalecteEngine.load({ vendorDir: resolve('vendor/grammalecte') })
}, 60_000)

beforeEach(() => {
  engine.setPersonalWords([])
  engine.setIgnoredRules([])
  engine.setOptions({})
})

describe('GrammalecteEngine : détection', () => {
  it('signale une erreur de conjugaison avec sa suggestion', () => {
    const issues = engine.check('Je suit content de te voir.')
    const conj = issues.find((i) => i.category === 'conj')
    expect(conj).toBeDefined()
    expect(conj?.kind).toBe('grammar')
    expect(conj?.text).toBe('suit')
    expect(conj?.suggestions).toContain('suis')
    expect('Je suit content de te voir.'.slice(conj!.start, conj!.end)).toBe('suit')
  })

  it('signale un accord de nombre et un participe passé', () => {
    const issues = engine.check('Il a manger des pomme hier soir.')
    expect(issues.map((i) => i.text)).toEqual(expect.arrayContaining(['manger', 'pomme']))
  })

  it("signale un mot inconnu comme faute d'orthographe", () => {
    const issues = engine.check('Le chat mange du poisonn frais.')
    const spelling = issues.find((i) => i.kind === 'spelling')
    expect(spelling?.text).toBe('poisonn')
    expect(spelling?.ruleId).toBe('spelling')
  })

  it('ne dit rien sur un texte correct', () => {
    expect(engine.check('Le chat dort tranquillement sur le canapé.')).toEqual([])
  })

  it('ne renvoie rien pour un texte vide ou blanc', () => {
    expect(engine.check('')).toEqual([])
    expect(engine.check('   \n ')).toEqual([])
  })

  it('trie les remarques par position et ne double pas un même mot', () => {
    const issues = engine.check("Elle est partie chez nous, et nous ne l'avont plus revu.")
    const starts = issues.map((i) => i.start)
    expect([...starts].sort((a, b) => a - b)).toEqual(starts)
    const keys = issues.map((i) => `${i.start}-${i.end}`)
    // Une faute d'orthographe n'est pas répétée par une remarque de grammaire au même endroit.
    for (const issue of issues.filter((i) => i.kind === 'spelling')) {
      expect(issues.filter((i) => i.start === issue.start && i.end === issue.end)).toHaveLength(1)
    }
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('propose des suggestions pour un mot mal orthographié', () => {
    expect(engine.suggest('apele')).toContain('appelle')
    expect(engine.suggest('apele').length).toBeLessThanOrEqual(8)
  })

  it('traite les espaces insécables (typographie française)', () => {
    const text = 'Vraiment ? Il dit « oui » à midi : tout va bien.'
    expect(engine.check(text)).toEqual([])
  })
})

describe('GrammalecteEngine : positions', () => {
  it("ramène les positions au texte d'origine après suppression des traits d'union conditionnels", () => {
    const text = 'Le fro\u00admage est bon : le chat mange du poisonn frais.'
    const issue = engine.check(text).find((i) => i.kind === 'spelling')
    expect(issue?.text).toBe('poisonn')
    expect(text.slice(issue!.start, issue!.end)).toBe('poisonn')
  })

  it('gère le texte en forme décomposée (NFD)', () => {
    const text = 'Le café est pret́ mais le poisonn est froid.'.normalize('NFD')
    for (const issue of engine.check(text)) {
      expect(text.slice(issue.start, issue.end)).toBe(issue.text)
    }
    const spelling = engine.check(text).find((i) => i.text === 'poisonn')
    expect(spelling).toBeDefined()
  })
})

describe('GrammalecteEngine : dictionnaire personnel', () => {
  const sentence = 'Le roi de Zarvolkien parle avec Xyzqorn.'

  it('signale les noms inventés puis les accepte une fois ajoutés', () => {
    const before = engine.check(sentence).filter((i) => i.kind === 'spelling')
    expect(before.map((i) => i.text)).toEqual(expect.arrayContaining(['Zarvolkien', 'Xyzqorn']))

    engine.setPersonalWords(['Zarvolkien', 'Xyzqorn'])
    expect(engine.check(sentence).filter((i) => i.kind === 'spelling')).toEqual([])
  })

  it('découpe une expression en mots', () => {
    expect(engine.setPersonalWords(['Zarvolkien Xyzqorn'])).toBe(2)
    expect(engine.check(sentence).filter((i) => i.kind === 'spelling')).toEqual([])
  })

  it('le dictionnaire se remplace (un mot retiré redevient une faute)', () => {
    engine.setPersonalWords(['Xyzqorn'])
    engine.setPersonalWords(['Zarvolkien'])
    const texts = engine.check(sentence).map((i) => i.text)
    expect(texts).toContain('Xyzqorn')
    expect(texts).not.toContain('Zarvolkien')
  })

  it('un dictionnaire vide désactive le dictionnaire personnel', () => {
    engine.setPersonalWords(['Xyzqorn'])
    expect(engine.setPersonalWords([])).toBe(0)
    expect(engine.check(sentence).map((i) => i.text)).toContain('Xyzqorn')
  })

  it('accepte les noms avec trait d’union ou accents', () => {
    engine.setPersonalWords(['Ærendil'])
    expect(engine.check('Ærendil arrive.').filter((i) => i.kind === 'spelling')).toEqual([])
  })
})

describe('GrammalecteEngine : règles ignorées', () => {
  it("n'émet plus les remarques d'une règle ignorée", () => {
    const text = 'Je suit content de te voir.'
    const rule = engine.check(text).find((i) => i.category === 'conj')!.ruleId
    engine.setIgnoredRules([rule])
    expect(engine.check(text).find((i) => i.ruleId === rule)).toBeUndefined()
    engine.setIgnoredRules([])
    expect(engine.check(text).find((i) => i.ruleId === rule)).toBeDefined()
  })
})

describe('GrammalecteEngine : performance', () => {
  it('vérifie un long chapitre en un temps raisonnable', () => {
    const paragraph =
      'Le vent soufflait sur la lande déserte, et les chevaux, fatigués par la longue route, avançaient lentement vers le village. '
    const start = Date.now()
    for (let i = 0; i < 100; i++) engine.check(paragraph.repeat(4))
    // 100 paragraphes de ~500 caractères (≈ 8 000 mots).
    expect(Date.now() - start).toBeLessThan(15_000)
  })
})

describe('GrammalecteEngine : catégories de contrôle', () => {
  it('GRAMMAR_OPTIONS reprend exactement les valeurs par défaut du moteur', () => {
    const defaults = engine.defaultOptions()
    for (const option of GRAMMAR_OPTIONS) {
      expect(defaults[option.id], option.id).toBe(option.default)
    }
  })

  it('couper une catégorie supprime ses remarques, la rétablir les ramène', () => {
    const text = 'Je suit content de te voir.'
    expect(engine.check(text).some((i) => i.category === 'conj')).toBe(true)
    engine.setOptions({ conj: false })
    expect(engine.check(text).some((i) => i.category === 'conj')).toBe(false)
    engine.setOptions({})
    expect(engine.check(text).some((i) => i.category === 'conj')).toBe(true)
  })

  it('active une catégorie coupée par défaut (répétitions)', () => {
    const text =
      'Le chevalier traversa la forêt sombre et le chevalier hésita devant la forêt sombre.'
    const base = engine.check(text).filter((i) => i.category === 'redon2')
    engine.setOptions({ redon2: true })
    const on = engine.check(text).filter((i) => i.category === 'redon2')
    expect(on.length).toBeGreaterThan(base.length)
  })

  it('ignore les catégories inconnues', () => {
    expect(() => engine.setOptions({ inexistante: true })).not.toThrow()
  })
})
