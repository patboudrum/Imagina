import type { Editor } from '@tiptap/core'
import { Fragment, type Node as PmNode } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'

/**
 * Passage de l'éditeur envoyé à l'assistant, et application de sa proposition (phase 13b).
 *
 * Règles (ADR-023) : rien n'est appliqué sans geste de l'auteur ; l'application est UNE transaction
 * ProseMirror (un seul « Annuler » la défait) ; si le texte visé a changé depuis l'envoi, on refuse
 * plutôt que d'écraser autre chose.
 */

/** Ce qui est visé dans le document : une sélection (`from < to`) ou un simple curseur (`from === to`). */
export interface AiTarget {
  from: number
  to: number
  /** Texte de la sélection au moment de l'envoi ('' pour un curseur). */
  text: string
}

export type ApplyMode = 'replace' | 'insert'
export type ApplyResult = 'ok' | 'stale' | 'empty'

/** Texte d'une plage : paragraphes séparés par une ligne vide, sauts de ligne conservés. */
function textOf(doc: PmNode, from: number, to: number): string {
  return doc.textBetween(from, to, '\n\n', '\n')
}

/**
 * Sélection actuelle de l'éditeur. Un triple clic termine au début du paragraphe suivant : la fin
 * est ramenée à la fin du texte réellement choisi.
 */
export function readTarget(editor: Editor): AiTarget {
  const { doc, selection } = editor.state
  const { from } = selection
  let to = selection.to
  if (from === to) return { from, to, text: '' }
  const $to = doc.resolve(to)
  if ($to.parentOffset === 0 && $to.parent.isTextblock) {
    const before = Selection.findFrom(doc.resolve($to.before()), -1, true)
    if (before && before.to > from) to = before.to
  }
  return { from, to, text: textOf(doc, from, to) }
}

/** Paragraphes d'une proposition (les lignes vides et les espaces autour sont écartés). */
export function proposalParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
}

function paragraphNodes(editor: Editor, parts: readonly string[]): PmNode[] {
  const { paragraph } = editor.schema.nodes
  if (!paragraph) return []
  return parts.map((part) => paragraph.create(null, editor.schema.text(part)))
}

/**
 * Applique la proposition.
 * - `replace` : remplace la sélection (le gras, l'italique et les liens du passage remplacé disparaissent) ;
 * - `insert` : ajoute la proposition en nouveaux paragraphes après le passage (ou au curseur).
 */
export function applyProposal(
  editor: Editor,
  target: AiTarget,
  proposal: string,
  mode: ApplyMode
): ApplyResult {
  const parts = proposalParagraphs(proposal)
  if (parts.length === 0) return 'empty'
  const { doc } = editor.state
  // Le texte visé doit être celui qui a été envoyé.
  if (
    target.to > doc.content.size ||
    (target.from < target.to && textOf(doc, target.from, target.to) !== target.text)
  ) {
    return 'stale'
  }
  if (mode === 'replace' && target.from === target.to) return 'stale'

  const nodes = paragraphNodes(editor, parts)
  const done = editor
    .chain()
    .command(({ tr }) => {
      if (mode === 'insert') {
        const $to = tr.doc.resolve(target.to)
        if ($to.parent.isTextblock && $to.parent.content.size === 0) {
          // Un paragraphe vide est rempli plutôt que laissé vide au-dessus.
          tr.replaceWith($to.before(), $to.after(), nodes)
        } else {
          tr.insert($to.parent.isTextblock ? $to.after() : target.to, nodes)
        }
        return true
      }
      const $from = tr.doc.resolve(target.from)
      const $to = tr.doc.resolve(target.to)
      if ($from.sameParent($to) && $from.parent.isTextblock) {
        // Dans un seul paragraphe : le premier paragraphe proposé remplace le texte, les autres suivent.
        tr.insertText(parts[0] ?? '', target.from, target.to)
        if (nodes.length > 1) {
          const after = tr.doc.resolve(tr.mapping.map(target.to)).after()
          tr.insert(after, nodes.slice(1))
        }
        return true
      }
      // Sur plusieurs blocs, un seul paragraphe proposé fusionne le début du premier et la fin du dernier.
      if (nodes.length === 1) {
        tr.replaceWith(target.from, target.to, editor.schema.text(parts[0] ?? ''))
        return true
      }
      // Plusieurs paragraphes proposés pour des blocs entiers : on remplace les blocs eux-mêmes
      // (sinon un paragraphe vide resterait au début).
      const wholeBlocks =
        $from.parentOffset === 0 &&
        $to.parentOffset === $to.parent.content.size &&
        $from.depth === $to.depth &&
        $from.parent.type.name === 'paragraph' &&
        $to.parent.type.name === 'paragraph'
      if (wholeBlocks) tr.replaceWith($from.before(), $to.after(), Fragment.from(nodes))
      else tr.replaceWith(target.from, target.to, Fragment.from(nodes))
      return true
    })
    .run()
  return done ? 'ok' : 'stale'
}
