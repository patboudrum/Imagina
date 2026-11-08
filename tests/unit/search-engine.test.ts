// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import {
  compileMatcher,
  docBlocks,
  expandReplacement,
  fold,
  makeContext,
  parseDoc,
  replaceInDoc,
  replaceInText
} from '@shared/search-engine'
import { DEFAULT_SEARCH_OPTIONS, type SearchOptions } from '@shared/search'

const opts = (extra: Partial<SearchOptions> = {}): SearchOptions => ({
  ...DEFAULT_SEARCH_OPTIONS,
  ...extra
})

const find = (text: string, term: string, extra: Partial<SearchOptions> = {}): string[] =>
  compileMatcher(term, opts(extra))
    .findAll(text, 100)
    .map((s) => text.slice(s.start, s.end))

describe('fold', () => {
  it('retire les accents et garde les positions', () => {
    const f = fold('Élève à l’été', false)
    expect(f.text).toBe('Eleve a l’ete')
    expect(f.origin).not.toBeNull()
  })
  it('gère les ligatures seulement si demandé, et le texte déjà décomposé', () => {
    expect(fold('cœur', true).text).toBe('coeur')
    expect(fold('cœur', false).text).toBe('cœur')
    expect(fold('été', false).text).toBe('ete')
  })
  it('ne copie rien pour un texte sans accent', () => {
    expect(fold('simple', false).origin).toBeNull()
  })
})

describe('recherche', () => {
  it('ignore la casse et les accents par défaut', () => {
    expect(find('Une Forêt, la foret, FORÊT.', 'foret')).toEqual(['Forêt', 'foret', 'FORÊT'])
  })
  it('respecte la casse et les accents à la demande', () => {
    expect(find('Forêt foret', 'Forêt', { caseSensitive: true, matchAccents: true })).toEqual([
      'Forêt'
    ])
    expect(find('forêt foret', 'foret', { matchAccents: true })).toEqual(['foret'])
    expect(find('Rose rose', 'rose', { caseSensitive: true })).toEqual(['rose'])
  })
  it('ramène les positions au texte d’origine, même avec des accents avant', () => {
    const text = 'Été précoce : le château'
    const [span] = compileMatcher('chateau', opts()).findAll(text, 5)
    expect(text.slice(span!.start, span!.end)).toBe('château')
    const [other] = compileMatcher('precoce', opts()).findAll(text, 5)
    expect(text.slice(other!.start, other!.end)).toBe('précoce')
  })
  it('trouve « oe » dans « œ » et inclut tout le caractère', () => {
    expect(find('un cœur gros', 'coeur')).toEqual(['cœur'])
    expect(find('un cœur', 'oeu')).toEqual(['œu'])
  })
  it('mot entier : pas de correspondance au milieu d’un mot', () => {
    expect(find('rose roses arrosé rose.', 'rose', { wholeWord: true })).toEqual(['rose', 'rose'])
    expect(find("l'ami", 'ami', { wholeWord: true })).toEqual(['ami'])
  })
  it('apostrophes droite et courbe équivalentes, espaces souples', () => {
    expect(find("qu’il et qu'il", "qu'il")).toEqual(['qu’il', "qu'il"])
    expect(find('un beau   jour', 'beau jour')).toEqual(['beau   jour'])
  })
  it('traite le texte comme littéral hors mode regex', () => {
    expect(find('a.b a+b axb', 'a.b')).toEqual(['a.b'])
    expect(find('(1+1)', '(1+1)')).toEqual(['(1+1)'])
  })
  it('expressions régulières, groupes et ancres de ligne', () => {
    expect(find('un 12 et 345', '\\d+', { regex: true })).toEqual(['12', '345'])
    expect(find('— Oui\n— Non', '^—', { regex: true })).toEqual(['—', '—'])
    expect(find('abc', 'a|c', { regex: true })).toEqual(['a', 'c'])
  })
  it('ignore les correspondances vides', () => {
    expect(find('abc', 'x*', { regex: true })).toEqual([])
    expect(find('abc', '^', { regex: true })).toEqual([])
  })
  it('refuse un motif invalide', () => {
    expect(() => compileMatcher('(', opts({ regex: true }))).toThrowError(AppError)
    try {
      compileMatcher('[a', opts({ regex: true }))
    } catch (error) {
      expect((error as AppError).code).toBe('search-invalid-pattern')
    }
  })
  it('refuse une recherche vide', () => {
    expect(() => compileMatcher('', opts())).toThrowError(AppError)
  })
  it('limite le nombre de correspondances', () => {
    expect(compileMatcher('a', opts()).findAll('a'.repeat(50), 7)).toHaveLength(7)
  })
})

describe('texte de remplacement', () => {
  it('littéral : le $ n’a pas de sens particulier', () => {
    const [span] = compileMatcher('a', opts()).findAll('a', 1)
    expect(expandReplacement('$1 $&', span!, false)).toBe('$1 $&')
  })
  it('regex : groupes numérotés et nommés, $&, $$', () => {
    const matcher = compileMatcher('(?<nom>\\w+) (\\w+)', opts({ regex: true }), true)
    const [span] = matcher.findAll('Jean Dupont', 1)
    expect(expandReplacement('$2, $1 ($<nom>) [$&] $$', span!, true)).toBe(
      'Dupont, Jean (Jean) [Jean Dupont] $'
    )
  })
  it('les groupes sont donnés en texte d’origine, avec leurs accents', () => {
    const matcher = compileMatcher('(é\\w+)', opts({ regex: true, matchAccents: false }), true)
    const [span] = matcher.findAll('un Éléphant', 1)
    expect(span!.groups[0]).toBe('Éléphant')
    expect(expandReplacement('<$1>', span!, true)).toBe('<Éléphant>')
  })
})

describe('contexte', () => {
  it('coupe, aplatit et signale les coupures', () => {
    const text = `${'a'.repeat(100)} cible\nsuite ${'b'.repeat(100)}`
    const start = text.indexOf('cible')
    const c = makeContext(text, start, start + 5, 10)
    expect(c.match).toBe('cible')
    expect(c.before.startsWith('…')).toBe(true)
    expect(c.after.endsWith('…')).toBe(true)
    expect(c.after).not.toContain('\n')
  })
})

const doc = (...blocks: unknown[]): string => JSON.stringify({ type: 'doc', content: blocks })
const para = (...inline: unknown[]): unknown => ({ type: 'paragraph', content: inline })
const text = (t: string, marks?: unknown[]): unknown =>
  marks ? { type: 'text', text: t, marks } : { type: 'text', text: t }
const bold = [{ type: 'bold' }]
const mention = (id: number): unknown[] => [{ type: 'mention', attrs: { entityId: id } }]

describe('paragraphes d’un document', () => {
  it('numérote les blocs de texte comme l’éditeur, y compris les vides et les imbriqués', () => {
    const json = doc(
      para(text('un')),
      { type: 'paragraph' },
      { type: 'blockquote', content: [para(text('deux'), { type: 'hardBreak' }, text('trois'))] },
      { type: 'sceneBreak' },
      { type: 'bulletList', content: [{ type: 'listItem', content: [para(text('quatre'))] }] }
    )
    const blocks = docBlocks(parseDoc(json)).map((b) => b.text)
    expect(blocks).toEqual(['un', '', 'deux\ntrois', 'quatre'])
  })
  it('rejette ce qui n’est pas un document', () => {
    expect(parseDoc('pas du json')).toBeNull()
    expect(parseDoc('{"type":"x"}')).toBeNull()
  })
})

describe('remplacement dans un document', () => {
  const replace = (
    json: string,
    term: string,
    by: string,
    extra: Partial<SearchOptions> = {},
    accept: (block: number, start: number) => boolean = () => true
  ): { doc: ReturnType<typeof parseDoc>; count: number; json: string } => {
    const matcher = compileMatcher(term, opts(extra), true)
    const result = replaceInDoc(json, matcher, by, !!extra.regex, accept, 1000)
    return { doc: parseDoc(result.json), count: result.count, json: result.json }
  }
  const textsOf = (d: ReturnType<typeof parseDoc>): string[] => docBlocks(d).map((b) => b.text)

  it('remplace et compte', () => {
    const r = replace(doc(para(text('Rose et rose')), para(text('sans'))), 'rose', 'Lise')
    expect(r.count).toBe(2)
    expect(textsOf(r.doc)).toEqual(['Lise et Lise', 'sans'])
  })
  it('ne touche à rien (même chaîne) quand rien ne correspond', () => {
    const json = doc(para(text('bonjour')))
    const r = replace(json, 'zzz', 'x')
    expect(r.count).toBe(0)
    expect(r.json).toBe(json)
  })
  it('conserve le gras autour et fusionne les morceaux identiques', () => {
    const r = replace(doc(para(text('un '), text('gros', bold), text(' chat'))), 'chat', 'chien')
    expect(r.doc?.content?.[0]?.content).toEqual([text('un '), text('gros', bold), text(' chien')])
  })
  it('l’occurrence à cheval sur deux mises en forme prend celle du début', () => {
    const r = replace(doc(para(text('un gr'), text('os chat', bold))), 'gros', 'petit')
    expect(textsOf(r.doc)).toEqual(['un petit chat'])
    expect(r.doc?.content?.[0]?.content).toEqual([text('un petit'), text(' chat', bold)])
  })
  it('garde un lien vers une fiche quand l’occurrence est dans le lien', () => {
    const json = doc(para(text('Voici '), text('Rose', mention(7)), text(' !')))
    const r = replace(json, 'Rose', 'Ruby')
    expect(r.doc?.content?.[0]?.content).toEqual([
      text('Voici '),
      text('Ruby', mention(7)),
      text(' !')
    ])
  })
  it('n’étend pas un lien à du texte voisin quand l’occurrence le dépasse', () => {
    const json = doc(para(text('Rose', mention(7)), text(' Dubois')))
    const r = replace(json, 'Rose Dubois', 'Lise Martin')
    expect(r.doc?.content?.[0]?.content).toEqual([text('Lise Martin')])
  })
  it('un remplacement avec saut de ligne crée un saut de ligne', () => {
    const r = replace(doc(para(text('a-b'))), '-', '\n')
    expect(r.doc?.content?.[0]?.content).toEqual([text('a'), { type: 'hardBreak' }, text('b')])
  })
  it('remplacer par rien supprime l’occurrence (et un bloc vidé reste un paragraphe vide)', () => {
    const r = replace(doc(para(text('abc')), para(text('x'))), 'x', '')
    expect(r.doc?.content?.[1]?.content).toEqual([])
    const r2 = replace(doc(para(text('un très bon')), para(text('bon'))), 'très ', '')
    expect(textsOf(r2.doc)).toEqual(['un bon', 'bon'])
  })
  it('remplace un saut de ligne', () => {
    const json = doc(para(text('a'), { type: 'hardBreak' }, text('b')))
    const r = replace(json, '\\n', ' / ', { regex: true })
    expect(textsOf(r.doc)).toEqual(['a / b'])
  })
  it('respecte les occurrences écartées', () => {
    const json = doc(para(text('un un')), para(text('un')))
    const r = replace(json, 'un', 'deux', {}, (block, start) => !(block === 0 && start === 0))
    expect(textsOf(r.doc)).toEqual(['un deux', 'deux'])
    expect(r.count).toBe(2)
  })
  it('groupes de capture et accents : le texte d’origine est réutilisé', () => {
    const r = replace(doc(para(text('Éloi Dupont'))), '(\\w+) (\\w+)', '$2 $1', { regex: true })
    expect(textsOf(r.doc)).toEqual(['Dupont Éloi'])
  })
  it('plusieurs occurrences dans un même nœud et accent ignoré', () => {
    const r = replace(doc(para(text('été Été ete'))), 'ete', 'hiver')
    expect(textsOf(r.doc)).toEqual(['hiver hiver hiver'])
  })
})

describe('remplacement dans un texte simple', () => {
  it('remplace et compte, avec exclusion', () => {
    const matcher = compileMatcher('a', opts())
    const r = replaceInText('a b a', matcher, 'X', false, (start) => start !== 0, 10)
    expect(r).toEqual({ text: 'a b X', count: 1 })
    expect(replaceInText('b', matcher, 'X', false, () => true, 10)).toEqual({ text: 'b', count: 0 })
  })
})
