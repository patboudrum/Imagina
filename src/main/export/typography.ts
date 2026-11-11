/**
 * Typographie française à l'export. Les paragraphes sont faits de « segments » (texte en gras,
 * en italique…) : les règles s'appliquent au paragraphe entier, sans jamais déplacer les limites
 * entre segments (les substitutions qui changent la longueur restent à l'intérieur d'un segment).
 *
 * Ce qui est fait : « ... » → « … », apostrophe droite entre deux lettres → « ’ », guillemets
 * droits " → « » (avec l'espace fine intérieure), espace avant « ; ! ? » et dans les guillemets → espace fine insécable, espace
 * avant « : » → espace insécable. Les autres espaces MANQUANTES ne sont pas ajoutées (l'éditeur
 * les insère à la frappe) ; un texte déjà correct n'est jamais modifié.
 */

/** Espace insécable (avant « : »). */
export const NBSP = '\u00a0'
/** Espace fine insécable (avant ; ! ? et dans les guillemets). */
export const NNBSP = '\u202f'

const SPACES = new Set([' ', NBSP, NNBSP])

function replaceInSegment(text: string): string {
  return text.replace(/\.{3}(?!\.)/gu, '…').replace(/(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}])/gu, '’')
}

const OPENERS = /[([{«—–]/u

/**
 * Guillemets droits " → « » avec l'espace fine qui manque à l'intérieur. La décision (ouvrant
 * ou fermant) tient compte du caractère précédent, même s'il est dans le segment d'avant ; les
 * espaces ajoutées restent dans le segment du guillemet.
 */
function convertQuotes(prepared: readonly string[]): string[] {
  const flat = prepared.join('')
  const out = prepared.map(() => '')
  let seg = 0
  let consumed = 0
  let previous: string | undefined
  for (let i = 0; i < flat.length; i++) {
    while (seg < prepared.length - 1 && consumed + (prepared[seg] as string).length <= i) {
      consumed += (prepared[seg] as string).length
      seg++
    }
    const ch = flat[i] as string
    let emit = ch
    if (ch === '"') {
      const opening = previous === undefined || SPACES.has(previous) || OPENERS.test(previous)
      const next = flat[i + 1]
      if (opening) emit = next !== undefined && !SPACES.has(next) ? `«${NNBSP}` : '«'
      else emit = previous !== undefined && !SPACES.has(previous) ? `${NNBSP}»` : '»'
    }
    out[seg] += emit
    previous = emit[emit.length - 1]
  }
  return out
}

/** Segments du paragraphe, mis en typographie française (même nombre de segments). */
export function frenchizeSegments(segments: readonly string[]): string[] {
  const prepared = convertQuotes(segments.map(replaceInSegment))
  const lengths = prepared.map((s) => s.length)
  // Unités UTF-16 (comme `lengths`) : les positions restent alignées sur les segments.
  const units = prepared.join('').split('')

  for (let i = 1; i < units.length; i++) {
    const current = units[i] as string
    const prev = units[i - 1] as string
    if (prev === '«' && SPACES.has(current)) units[i] = NNBSP
    if (!SPACES.has(prev)) continue
    // Une espace en début de paragraphe ou après une autre espace n'est pas « avant » un signe.
    const before = units[i - 2]
    if (before === undefined || SPACES.has(before) || before === '«') continue
    if (current === ';' || current === '!' || current === '?' || current === '»') {
      units[i - 1] = NNBSP
    } else if (current === ':') {
      units[i - 1] = NBSP
    }
  }

  const joined = units.join('')
  const result: string[] = []
  let offset = 0
  for (const length of lengths) {
    result.push(joined.slice(offset, offset + length))
    offset += length
  }
  return result
}
