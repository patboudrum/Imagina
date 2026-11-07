/**
 * Typographie française à la frappe : fonction pure, sans ProseMirror ni DOM.
 *
 * Étant donné le texte qui précède le curseur dans le paragraphe et le caractère tapé, elle
 * indique quoi supprimer avant le curseur et quoi insérer à la place (ou `null` : ne rien
 * faire, le caractère est inséré normalement).
 *
 * Règles : apostrophe courbe ’ ; guillemets « » avec espace fine insécable à l'intérieur ;
 * espace fine insécable avant ; ! ? et insécable avant : ; points de suspension … ;
 * tiret de dialogue « — » en début de paragraphe.
 */

/** Espace insécable (avant « : »). */
export const NBSP = ' '
/** Espace fine insécable (avant ; ! ? et à l'intérieur des guillemets). */
export const NNBSP = ' '

export interface TypographyEdit {
  /** Nombre de caractères à supprimer juste avant le curseur. */
  deleteBefore: number
  /** Texte à insérer (peut être vide : le caractère tapé est alors avalé). */
  insert: string
}

const isSpace = (c: string | undefined): boolean => c === ' ' || c === NBSP || c === NNBSP

/** Le « mot » en cours ressemble à une adresse (URL, courriel, paramètre) : ne pas toucher. */
function looksLikeAddress(before: string, typed: string): boolean {
  const word = /\S*$/u.exec(before)?.[0] ?? ''
  if (/[/@=]|www\./iu.test(word)) return true
  // « https: », « mailto: »… (le deux-points d'un schéma d'adresse n'est pas de la ponctuation)
  return typed === ':' && /^(?:https?|ftp|mailto)$/iu.test(word)
}

/** Ponctuation haute : espace (fine ou normale) insécable avant le signe, sauf cas particuliers. */
function spacedBefore(
  before: string,
  typed: string,
  space: string,
  allowAfterDigit: boolean
): TypographyEdit | null {
  if (looksLikeAddress(before, typed)) return null
  const prev = before.at(-1)
  if (prev === undefined) return null

  if (isSpace(prev)) {
    const beforeSpace = before.at(-2)
    // Début de paragraphe, double espace, ou espace qui suit « : on laisse tel quel.
    if (beforeSpace === undefined || isSpace(beforeSpace) || beforeSpace === '«') return null
    if (prev === space) return null // déjà correct : le signe est inséré normalement
    return { deleteBefore: 1, insert: space + typed }
  }
  const attaches = allowAfterDigit
    ? /[\p{L}\p{N})\]»"’%]/u.test(prev)
    : /[\p{L})\]»"’%]/u.test(prev)
  if (!attaches) return null
  return { deleteBefore: 0, insert: space + typed }
}

export function frenchTypographyEdit(before: string, typed: string): TypographyEdit | null {
  const prev = before.at(-1)

  switch (typed) {
    case "'":
      return { deleteBefore: 0, insert: '’' }

    case '"': {
      const opening = before.length === 0 || /[\s([{—–/]$/u.test(before)
      if (opening) return { deleteBefore: 0, insert: `«${NNBSP}` }
      return isSpace(prev)
        ? { deleteBefore: 1, insert: `${NNBSP}»` }
        : { deleteBefore: 0, insert: `${NNBSP}»` }
    }

    case '«':
      return { deleteBefore: 0, insert: `«${NNBSP}` }

    case '»':
      return isSpace(prev)
        ? { deleteBefore: 1, insert: `${NNBSP}»` }
        : { deleteBefore: 0, insert: `${NNBSP}»` }

    case '<':
      // « << » devient « (comme dans de nombreux claviers et traitements de texte)
      return prev === '<' ? { deleteBefore: 1, insert: `«${NNBSP}` } : null

    case '>':
      if (prev !== '>') return null
      return isSpace(before.at(-2))
        ? { deleteBefore: 2, insert: `${NNBSP}»` }
        : { deleteBefore: 1, insert: `${NNBSP}»` }

    case '.':
      // Trois points consécutifs deviennent « … » (mais pas une suite plus longue).
      if (before.endsWith('..') && before.at(-3) !== '.') return { deleteBefore: 2, insert: '…' }
      return null

    case ' ':
      // Un tiret (ou demi-cadratin) en début de paragraphe suivi d'une espace : tiret de dialogue.
      if (before === '-' || before === '–' || before === '—') {
        return { deleteBefore: 1, insert: `—${NBSP}` }
      }
      // Après « « », l'espace insécable fine existe déjà : on avale l'espace tapée.
      if (before.endsWith(`«${NNBSP}`)) return { deleteBefore: 0, insert: '' }
      if (prev === '«') return { deleteBefore: 0, insert: NNBSP }
      return null

    case ';':
    case '!':
    case '?':
      // Pas d'espace entre signes de ponctuation hauts (« ?! », « !! »).
      return spacedBefore(before, typed, NNBSP, true)

    case ':':
      return spacedBefore(before, typed, NBSP, false)

    default:
      return null
  }
}
