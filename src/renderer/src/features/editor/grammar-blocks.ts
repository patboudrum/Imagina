import type { Node as PMNode } from '@tiptap/pm/model'
import { GRAMMAR_OPTIONS, SPELLING_RULE_ID, type GrammarIssue } from '@shared/grammar'

/**
 * Logique pure de la correction dans l'éditeur : découpage du document en paragraphes à
 * vérifier et conversion des positions du correcteur (dans le texte du paragraphe) en
 * positions du document.
 */

/** Un bloc de texte (paragraphe, titre…) à vérifier. */
export interface TextBlock {
  /** Position juste avant le bloc : le contenu commence à `pos + 1`. */
  pos: number
  text: string
}

/** Une remarque placée dans le document. */
export interface LocatedIssue {
  issue: GrammarIssue
  from: number
  to: number
}

/** Longueur minimale d'un bloc qui vaut la peine d'être vérifié. */
const MIN_CHECK_LENGTH = 2

/**
 * Blocs de texte du document, dans l'ordre. Chaque caractère du texte d'un bloc correspond à
 * exactement une position du document (les sauts de ligne comptent pour un caractère `\n`),
 * donc `position = bloc.pos + 1 + décalage`.
 */
export function collectTextBlocks(doc: PMNode): TextBlock[] {
  const blocks: TextBlock[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    if (!node.type.spec.code) {
      const text = node.textBetween(0, node.content.size, undefined, '\n')
      if (text.trim().length >= MIN_CHECK_LENGTH) blocks.push({ pos, text })
    }
    return false // pas de bloc dans un bloc de texte
  })
  return blocks
}

/** Place les remarques d'un bloc dans le document (en écartant celles qui sortiraient du bloc). */
export function locateIssues(block: TextBlock, issues: readonly GrammarIssue[]): LocatedIssue[] {
  const located: LocatedIssue[] = []
  for (const issue of issues) {
    if (issue.start < 0 || issue.end > block.text.length || issue.end <= issue.start) continue
    located.push({
      issue,
      from: block.pos + 1 + issue.start,
      to: block.pos + 1 + issue.end
    })
  }
  return located
}

export type IssueVisual = 'spelling' | 'grammar' | 'style'

const GROUP_BY_OPTION = new Map(GRAMMAR_OPTIONS.map((o) => [o.id, o.group]))

/**
 * Apparence d'une remarque : orthographe (rouge), grammaire (bleu) ou
 * style et typographie (ambre, pointillé). Les trois se distinguent aussi par la forme du trait.
 */
export function issueVisual(issue: GrammarIssue): IssueVisual {
  if (issue.kind === 'spelling' || issue.ruleId === SPELLING_RULE_ID) return 'spelling'
  const group = GROUP_BY_OPTION.get(issue.category)
  return group === 'grammar' || group === 'words' ? 'grammar' : 'style'
}

/** Clé d'une occurrence pour « ignorer cette fois » : même règle, même texte signalé. */
export function occurrenceKey(issue: GrammarIssue): string {
  return `${issue.ruleId}\u0000${issue.text}`
}

/** Remarque la plus précise (la plus courte) qui couvre une position. */
export function issueAt(issues: readonly LocatedIssue[], pos: number): LocatedIssue | null {
  let best: LocatedIssue | null = null
  for (const located of issues) {
    if (pos < located.from || pos > located.to) continue
    if (!best || located.to - located.from < best.to - best.from) best = located
  }
  return best
}

/** Remarque suivante (ou précédente) par rapport à une position, avec retour au début/à la fin. */
export function neighborIssue(
  issues: readonly LocatedIssue[],
  pos: number,
  direction: 1 | -1
): LocatedIssue | null {
  if (issues.length === 0) return null
  const sorted = [...issues].sort((a, b) => a.from - b.from || a.to - b.to)
  if (direction === 1) return sorted.find((i) => i.from > pos) ?? sorted[0] ?? null
  return [...sorted].reverse().find((i) => i.from < pos) ?? sorted[sorted.length - 1] ?? null
}
