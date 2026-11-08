/**
 * Préparation du texte pour Grammalecte, qui travaille sur du texte en forme NFC et sans
 * trait d'union conditionnel (U+00AD). Les positions renvoyées par le moteur sont
 * ramenées au texte d'origine, pour que les soulignements tombent au bon endroit.
 */

const SOFT_HYPHEN = '­'

export interface PreparedText {
  /** Texte à analyser. */
  text: string
  /** Position d'origine d'un début d'intervalle du texte analysé. */
  toOriginalStart(index: number): number
  /** Position d'origine de la fin (exclue) d'un intervalle du texte analysé. */
  toOriginalEnd(index: number): number
}

const IDENTITY: Pick<PreparedText, 'toOriginalStart' | 'toOriginalEnd'> = {
  toOriginalStart: (index) => index,
  toOriginalEnd: (index) => index
}

export function prepareText(original: string): PreparedText {
  // Cas courant : rien à modifier, les positions sont identiques.
  if (!original.includes(SOFT_HYPHEN) && original.normalize('NFC') === original) {
    return { text: original, ...IDENTITY }
  }

  // Unités : un caractère de base suivi de ses signes combinants. La composition NFC
  // ne mélange jamais deux unités, on peut donc normaliser unité par unité.
  const units = original.split(/(?=[^\p{M}])/u)
  const starts: number[] = []
  const ends: number[] = []
  let text = ''
  let offset = 0
  for (const unit of units) {
    const begin = offset
    offset += unit.length
    const stripped = unit.split(SOFT_HYPHEN).join('')
    if (stripped.length === 0) continue
    const normalized = stripped.normalize('NFC')
    const sameLength = stripped === unit && normalized.length === unit.length
    for (let i = 0; i < normalized.length; i++) {
      starts.push(sameLength ? begin + i : begin)
      ends.push(sameLength ? begin + i + 1 : offset)
    }
    text += normalized
  }

  return {
    text,
    toOriginalStart: (index) => starts[Math.min(Math.max(index, 0), starts.length - 1)] ?? 0,
    toOriginalEnd: (index) =>
      index <= 0 ? 0 : (ends[Math.min(index, ends.length) - 1] ?? original.length)
  }
}
