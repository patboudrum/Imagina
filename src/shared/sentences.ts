/**
 * Découpage d'un paragraphe en phrases, pour le focus « phrase » du mode sans distraction.
 * Heuristique pour le français : on coupe après . ! ? … (suivis éventuellement de guillemets ou
 * parenthèses fermants) si une espace suit et que la phrase suivante commence comme une phrase
 * (majuscule, chiffre, guillemet ouvrant, tiret de dialogue…). Pas de coupure après une
 * abréviation courante (« M. », « Mme », « etc. ») ni après une initiale (« J. R. R. »), ni
 * avant une minuscule (« — Vraiment ? dit-il. »).
 */

export interface TextRange {
  start: number
  end: number
}

const TERMINATORS = new Set(['.', '!', '?', '…'])
const CLOSERS = new Set(['»', '”', '"', "'", '’', ')', ']', '›'])
/** `\s` couvre aussi les espaces insécables (U+00A0, U+202F). */
const SPACES = /\s/u
/** Fermants qui peuvent suivre une espace (les autres pourraient ouvrir la phrase suivante). */
const SPACED_CLOSERS = new Set(['»', '›'])
/** Abréviations après lesquelles un point ne termine pas la phrase (comparées en minuscules). */
const ABBREVIATIONS = new Set([
  'm',
  'mm',
  'mme',
  'mmes',
  'mlle',
  'mlles',
  'dr',
  'pr',
  'me',
  'mgr',
  'st',
  'ste',
  'cf',
  'etc',
  'vol',
  'chap',
  'fig',
  'p',
  'pp',
  'n°',
  'av',
  'apr',
  'env',
  'cie',
  'éd',
  'sr',
  'jr'
])

function isUpperLetter(ch: string): boolean {
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase()
}

/** Le caractère peut-il commencer une nouvelle phrase ? */
function startsSentence(ch: string): boolean {
  if (/\p{N}/u.test(ch)) return true
  if (isUpperLetter(ch)) return true
  return /[«“"‹([—–\-…¿¡]/u.test(ch)
}

/** Mot (lettres) qui précède la position `index` du point. */
function wordBefore(text: string, index: number): string {
  let i = index
  while (i > 0 && /[\p{L}°]/u.test(text.charAt(i - 1))) i -= 1
  return text.slice(i, index)
}

function isAbbreviation(text: string, dotIndex: number): boolean {
  const word = wordBefore(text, dotIndex)
  if (word === '') return false
  // Initiale isolée (« J. R. R. Tolkien ») ; une lettre seule en fin de phrase est rare.
  if (word.length === 1 && isUpperLetter(word)) return true
  return ABBREVIATIONS.has(word.toLowerCase())
}

/**
 * Phrases du texte : intervalles contigus qui couvrent tout le texte (l'espace qui suit une
 * phrase lui appartient). Un texte vide donne une phrase vide.
 */
export function splitSentences(text: string): TextRange[] {
  const ranges: TextRange[] = []
  let start = 0
  let i = 0
  while (i < text.length) {
    const ch = text.charAt(i)
    if (!TERMINATORS.has(ch)) {
      i += 1
      continue
    }
    // Fin d'une série de ponctuations (« ?! », « ... »), puis guillemets / parenthèses fermants.
    let end = i + 1
    while (end < text.length && TERMINATORS.has(text.charAt(end))) end += 1
    for (;;) {
      while (end < text.length && CLOSERS.has(text.charAt(end))) end += 1
      // Typographie française : l'espace (insécable) peut précéder le guillemet fermant (« Viens. »).
      let spaced = end
      while (spaced < text.length && SPACES.test(text.charAt(spaced))) spaced += 1
      if (spaced > end && SPACED_CLOSERS.has(text.charAt(spaced))) end = spaced + 1
      else break
    }
    // Il faut au moins une espace, puis le début d'une phrase.
    let next = end
    while (next < text.length && SPACES.test(text.charAt(next))) next += 1
    const hasSpace = next > end
    const nextChar = text.charAt(next)
    const boundary =
      hasSpace &&
      next < text.length &&
      startsSentence(nextChar) &&
      !(ch === '.' && end === i + 1 && isAbbreviation(text, i))
    if (boundary) {
      ranges.push({ start, end: next })
      start = next
    }
    i = Math.max(end, i + 1)
  }
  ranges.push({ start, end: text.length })
  return ranges
}

/**
 * Phrase qui contient le curseur (décalage dans le texte). Le curseur placé juste après
 * l'espace qui suit une phrase appartient déjà à la suivante ; en fin de texte, c'est la dernière.
 */
export function sentenceAt(ranges: readonly TextRange[], offset: number): TextRange {
  const found = ranges.find((r) => offset >= r.start && offset < r.end)
  return found ?? ranges[ranges.length - 1] ?? { start: 0, end: 0 }
}
