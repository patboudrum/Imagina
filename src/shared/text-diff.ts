import { docToPlainText } from './prosemirror-text'

/** Comparaison de textes (instantané ↔ texte actuel) : paragraphes, puis mots. */

export type DiffKind = 'same' | 'add' | 'remove'

export interface DiffOp<T> {
  kind: DiffKind
  value: T
}

/** Au-delà de ce nombre de cases de calcul, on renonce à l'alignement fin (texte énorme). */
const MAX_CELLS = 4_000_000

/** Plus longue sous-suite commune : opérations qui transforment `a` en `b`. */
export function diffSequences<T>(a: readonly T[], b: readonly T[]): DiffOp<T>[] {
  // Les débuts et fins identiques n'ont pas besoin d'être alignés.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }

  const head: DiffOp<T>[] = a.slice(0, start).map((value) => ({ kind: 'same', value }))
  const tail: DiffOp<T>[] = a.slice(endA).map((value) => ({ kind: 'same', value }))
  const midA = a.slice(start, endA)
  const midB = b.slice(start, endB)

  let middle: DiffOp<T>[]
  if (midA.length === 0 || midB.length === 0 || midA.length * midB.length > MAX_CELLS) {
    middle = [
      ...midA.map((value): DiffOp<T> => ({ kind: 'remove', value })),
      ...midB.map((value): DiffOp<T> => ({ kind: 'add', value }))
    ]
  } else {
    middle = lcsDiff(midA, midB)
  }
  return [...head, ...middle, ...tail]
}

function lcsDiff<T>(a: readonly T[], b: readonly T[]): DiffOp<T>[] {
  const n = a.length
  const m = b.length
  const width = m + 1
  const table = new Uint32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j]
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0)
    }
  }
  const ops: DiffOp<T>[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    const x = a[i] as T
    const y = b[j] as T
    if (x === y) {
      ops.push({ kind: 'same', value: x })
      i++
      j++
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) {
      ops.push({ kind: 'remove', value: x })
      i++
    } else {
      ops.push({ kind: 'add', value: y })
      j++
    }
  }
  while (i < n) ops.push({ kind: 'remove', value: a[i++] as T })
  while (j < m) ops.push({ kind: 'add', value: b[j++] as T })
  return ops
}

/** Paragraphes (un par ligne) d'un document ProseMirror sérialisé. */
export function docToParagraphs(docJson: string): string[] {
  const text = docToPlainText(docJson)
  return text === '' ? [] : text.split('\n')
}

/** Découpe en mots en gardant les espaces : concaténer les morceaux redonne le texte. */
export function splitWords(text: string): string[] {
  return text.match(/\s+|[^\s]+/gu) ?? []
}

export interface ParagraphDiff {
  kind: DiffKind | 'change'
  text: string
  /** Paragraphe modifié : le texte découpé en mots marqués (ajout / suppression / inchangé). */
  words?: DiffOp<string>[]
}

/**
 * Compare deux textes paragraphe par paragraphe. Dans un bloc de différences, les paragraphes
 * supprimés et ajoutés sont appariés dans l'ordre : chaque paire est une modification, affichée
 * sur une ligne avec les mots modifiés mis en évidence.
 */
export function diffParagraphs(
  before: readonly string[],
  after: readonly string[]
): ParagraphDiff[] {
  const ops = diffSequences(before, after)
  const result: ParagraphDiff[] = []
  let removed: string[] = []
  let added: string[] = []

  const flush = (): void => {
    const pairs = Math.min(removed.length, added.length)
    for (let k = 0; k < pairs; k++) {
      const from = removed[k] as string
      const to = added[k] as string
      result.push({
        kind: 'change',
        text: to,
        words: diffSequences(splitWords(from), splitWords(to))
      })
    }
    for (const text of removed.slice(pairs)) result.push({ kind: 'remove', text })
    for (const text of added.slice(pairs)) result.push({ kind: 'add', text })
    removed = []
    added = []
  }

  for (const op of ops) {
    if (op.kind === 'same') {
      flush()
      result.push({ kind: 'same', text: op.value })
    } else if (op.kind === 'remove') {
      removed.push(op.value)
    } else {
      added.push(op.value)
    }
  }
  flush()
  return result
}

/** Résumé chiffré d'une comparaison (une modification compte pour un ajout et une suppression). */
export function summarizeDiff(diff: readonly ParagraphDiff[]): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const d of diff) {
    if (d.kind === 'add' || d.kind === 'change') added++
    if (d.kind === 'remove' || d.kind === 'change') removed++
  }
  return { added, removed }
}
