/**
 * Analyse du texte (phase 10) : compteurs, phrases, vocabulaire, mots fréquents, échos et
 * expressions répétées. Fonction PURE sur des textes bruts (un par scène, paragraphes séparés
 * par « \n ») ; le processus principal lui donne le texte enregistré des scènes.
 */
import { countChars, countCharsNoSpaces, countWords, readingMinutes } from './prosemirror-text'
import { splitSentences } from './sentences'
import { STATS_LIMITS, type TextStats } from './stats'

/**
 * Mots-outils français écartés des mots fréquents (articles, pronoms, prépositions, conjonctions,
 * formes courantes d'« être » et d'« avoir », adverbes très courants). Liste volontairement
 * modeste : mieux vaut un mot-outil de trop dans la liste qu'un mot utile masqué.
 */
const STOP_WORDS = new Set(
  `
  les des une aux ces ses mes tes nos vos leur leurs son sa ses mon ma ton ta notre votre
  que qui quoi dont où quand comme car donc mais ou et ni or
  est sont suis es sommes êtes était étaient étais étions étiez fut furent sera seront serait
  serais seraient été étant être soit soient
  ai as avons avez ont avait avaient avais avions aviez eut eurent aura auront aurait auraient
  eu ayant avoir
  fait faire fais faisait faisaient font
  pas plus moins très trop peu bien mal aussi encore déjà toujours jamais rien tout tous toute
  toutes même autre autres alors puis ainsi cependant pourtant toutefois
  dans sur sous par pour avec sans chez vers entre contre depuis pendant après avant lors
  elle elles ils nous vous lui leur eux moi toi soi
  ceci cela celui celle ceux celles cet cette
  ici là oui non voici voilà
  dit dis disait
  comme quel quelle quels quelles quelque quelques
  y en ne se me te le la lu du de un au ce ça
`
    .split(/\s+/u)
    .filter(Boolean)
)

/** Mot : lettres / chiffres, tirets internes gardés (« dit-il »), apostrophes = élision (coupure). */
const WORD_RE = /[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*/gu

const MIN_WORD_LENGTH = 3
const MIN_ECHO_COUNT = 3
const MIN_ECHO_PAIRS = 2
const MIN_PHRASE_COUNT = 3

function tokens(text: string): string[] {
  return (text.normalize('NFC').toLowerCase().match(WORD_RE) ?? []) as string[]
}

function isContent(word: string): boolean {
  return word.length >= MIN_WORD_LENGTH && !STOP_WORDS.has(word) && !/^\d+$/u.test(word)
}

function byCountThenAlpha<T extends { count: number }>(key: (item: T) => string) {
  return (a: T, b: T): number => b.count - a.count || key(a).localeCompare(key(b), 'fr')
}

/** Coupe la liste des textes au-delà de la limite de caractères ; dit si elle a été coupée. */
function capTexts(texts: readonly string[]): { used: string[]; truncated: boolean } {
  const used: string[] = []
  let budget: number = STATS_LIMITS.textChars
  for (const text of texts) {
    if (text.length <= budget) {
      used.push(text)
      budget -= text.length
    } else {
      if (budget > 0) used.push(text.slice(0, budget))
      return { used, truncated: true }
    }
  }
  return { used, truncated: false }
}

export function analyzeText(texts: readonly string[]): TextStats {
  const { used, truncated } = capTexts(texts)

  let words = 0
  let chars = 0
  let charsNoSpaces = 0
  let paragraphs = 0
  let sentences = 0
  let sentenceWords = 0
  let longest = 0
  let tokenTotal = 0
  const frequency = new Map<string, number>()
  const echoPairs = new Map<string, number>()

  for (const text of used) {
    words += countWords(text)
    chars += countChars(text)
    charsNoSpaces += countCharsNoSpaces(text)
    const last = new Map<string, number>()
    let position = 0
    for (const paragraph of text.split('\n')) {
      if (paragraph.trim() === '') continue
      paragraphs++
      for (const range of splitSentences(paragraph)) {
        const n = countWords(paragraph.slice(range.start, range.end))
        if (n === 0) continue
        sentences++
        sentenceWords += n
        if (n > longest) longest = n
      }
      for (const word of tokens(paragraph)) {
        position++
        tokenTotal++
        frequency.set(word, (frequency.get(word) ?? 0) + 1)
        if (!isContent(word)) continue
        const before = last.get(word)
        if (before !== undefined && position - before <= STATS_LIMITS.echoWindow) {
          echoPairs.set(word, (echoPairs.get(word) ?? 0) + 1)
        }
        last.set(word, position)
      }
    }
  }

  const frequentWords = [...frequency]
    .filter(([word, count]) => count >= STATS_LIMITS.minFrequent && isContent(word))
    .map(([word, count]) => ({ word, count }))
    .sort(byCountThenAlpha((w) => w.word))
    .slice(0, STATS_LIMITS.listSize)

  const echoes = [...echoPairs]
    .filter(
      ([word, pairs]) => pairs >= MIN_ECHO_PAIRS && (frequency.get(word) ?? 0) >= MIN_ECHO_COUNT
    )
    .map(([word, pairs]) => ({ word, pairs, count: frequency.get(word) ?? 0 }))
    .sort((a, b) => b.pairs - a.pairs || b.count - a.count || a.word.localeCompare(b.word, 'fr'))
    .slice(0, STATS_LIMITS.listSize)

  return {
    scenes: used.length,
    truncated,
    words,
    chars,
    charsNoSpaces,
    paragraphs,
    sentences,
    averageSentenceWords: sentences > 0 ? Math.round((sentenceWords / sentences) * 10) / 10 : 0,
    longestSentenceWords: longest,
    vocabularyRatio: tokenTotal > 0 ? frequency.size / tokenTotal : 0,
    readingMinutes: readingMinutes(words),
    frequentWords,
    echoes,
    phrases: repeatedPhrases(used, frequency)
  }
}

/**
 * Groupes de trois mots consécutifs (dans un paragraphe) qui reviennent au moins trois fois ;
 * ceux qui ne contiennent que des mots-outils (« il y a ») sont écartés. Seconde passe : on ne
 * retient que les groupes dont chaque mot est lui-même répété, ce qui borne la mémoire.
 */
function repeatedPhrases(
  texts: readonly string[],
  frequency: ReadonlyMap<string, number>
): TextStats['phrases'] {
  const counts = new Map<string, number>()
  for (const text of texts) {
    for (const paragraph of text.split('\n')) {
      const list = tokens(paragraph)
      for (let i = 0; i + 2 < list.length; i++) {
        const a = list[i]!
        const b = list[i + 1]!
        const c = list[i + 2]!
        if ((frequency.get(a) ?? 0) < MIN_PHRASE_COUNT) continue
        if ((frequency.get(b) ?? 0) < MIN_PHRASE_COUNT) continue
        if ((frequency.get(c) ?? 0) < MIN_PHRASE_COUNT) continue
        if (!isContent(a) && !isContent(b) && !isContent(c)) continue
        const phrase = `${a} ${b} ${c}`
        counts.set(phrase, (counts.get(phrase) ?? 0) + 1)
      }
    }
  }
  return [...counts]
    .filter(([, count]) => count >= MIN_PHRASE_COUNT)
    .map(([phrase, count]) => ({ phrase, count }))
    .sort(byCountThenAlpha((p) => p.phrase))
    .slice(0, STATS_LIMITS.listSize)
}
