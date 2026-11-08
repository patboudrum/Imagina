import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown } from '@renderer/lib/markdown'

describe('Markdown – blocs', () => {
  it('titres, paragraphes, séparateur', () => {
    const blocks = parseMarkdown('# Titre\n\nUne ligne\nsuite.\n\n---\n\n### Petit titre')
    expect(blocks.map((b) => b.t)).toEqual(['heading', 'paragraph', 'rule', 'heading'])
    expect(blocks[0]).toMatchObject({ level: 1 })
    expect(blocks[1]).toEqual({ t: 'paragraph', c: [{ t: 'text', v: 'Une ligne suite.' }] })
    expect(blocks[3]).toMatchObject({ level: 3 })
  })

  it('listes à puces et numérotées', () => {
    const [bullets, numbers] = parseMarkdown('- un\n* deux\n\n1. premier\n2) second')
    expect(bullets).toMatchObject({ t: 'list', ordered: false })
    expect((bullets as { items: unknown[] }).items).toHaveLength(2)
    expect(numbers).toMatchObject({ t: 'list', ordered: true })
    expect((numbers as { items: unknown[] }).items).toHaveLength(2)
  })

  it('citation (imbriquable, bornée) et code', () => {
    const [quote, code] = parseMarkdown('> cité\n> encore\n\n```\n# pas un titre\n```')
    expect(quote).toMatchObject({ t: 'quote' })
    expect(code).toEqual({ t: 'code', v: '# pas un titre' })
    const deep = parseMarkdown('>'.repeat(50) + ' profond')
    expect(deep).toHaveLength(1) // pas d'explosion de profondeur
  })

  it('bloc de code jamais fermé : jusqu’à la fin du texte', () => {
    expect(parseMarkdown('```\nligne 1\nligne 2')).toEqual([{ t: 'code', v: 'ligne 1\nligne 2' }])
  })

  it('texte vide ou fins de ligne Windows', () => {
    expect(parseMarkdown('')).toEqual([])
    expect(parseMarkdown('a\r\n\r\nb').map((b) => b.t)).toEqual(['paragraph', 'paragraph'])
  })

  it('reste rapide sur un très gros texte', () => {
    const text = Array.from(
      { length: 20_000 },
      (_, i) => `Ligne **${i}** avec *style* et [lien](https://a.fr)`
    ).join('\n\n')
    const start = Date.now()
    expect(parseMarkdown(text)).toHaveLength(20_000)
    expect(Date.now() - start).toBeLessThan(2000)
  })
})

describe('Markdown – en ligne', () => {
  it('gras, italique, code', () => {
    expect(parseInline('a **b** *c* `d`')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'strong', c: [{ t: 'text', v: 'b' }] },
      { t: 'text', v: ' ' },
      { t: 'em', c: [{ t: 'text', v: 'c' }] },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'd' }
    ])
  })

  it('le tiret bas dans un mot n’est pas de l’italique', () => {
    expect(parseInline('un_nom_de_variable')).toEqual([{ t: 'text', v: 'un_nom_de_variable' }])
    expect(parseInline('_vrai_')).toEqual([{ t: 'em', c: [{ t: 'text', v: 'vrai' }] }])
  })

  it('liens : seulement http(s) ; les autres schémas ne deviennent jamais des liens', () => {
    expect(parseInline('[site](https://exemple.fr)')).toEqual([
      { t: 'link', href: 'https://exemple.fr', c: [{ t: 'text', v: 'site' }] }
    ])
    // Une parenthèse restante après l'adresse reste du texte ordinaire (jamais un lien).
    const trap = parseInline('[piège](javascript:alert(1))')
    expect(trap.every((part) => part.t === 'text')).toBe(true)
    expect(trap.map((part) => (part.t === 'text' ? part.v : '')).join('')).toBe('piège)')
    expect(parseInline('[piège](file:///etc/passwd)')).toEqual([{ t: 'text', v: 'piège' }])
    expect(parseInline('[sans cible]()')).toEqual([{ t: 'text', v: '[sans cible]()' }])
  })

  it('images : seulement le texte alternatif', () => {
    expect(parseInline('![dessin](https://exemple.fr/a.png)')).toEqual([{ t: 'text', v: 'dessin' }])
  })

  it('le HTML reste du texte', () => {
    expect(parseInline('<script>alert(1)</script>')).toEqual([
      { t: 'text', v: '<script>alert(1)</script>' }
    ])
  })

  it('imbrication bornée', () => {
    const nested = '**' + '*a*'.repeat(100) + '**'
    expect(() => parseInline(nested)).not.toThrow()
  })
})
