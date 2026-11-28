import type { Editor } from '@tiptap/core'

/**
 * Éditeur actuellement affiché : permet à la palette de commandes d'agir sur le texte sans que
 * l'éditeur ne soit passé de composant en composant.
 */
let current: Editor | null = null

export function setCurrentEditor(editor: Editor | null): void {
  current = editor
}

/** Retire l'éditeur courant, mais seulement s'il s'agit encore de celui-ci (un autre a pu le remplacer). */
export function clearCurrentEditor(editor: Editor): void {
  if (current === editor) current = null
}

export function getCurrentEditor(): Editor | null {
  return current && !current.isDestroyed ? current : null
}

/** Relance la vérification de l'éditeur actuel (dictionnaire, règles ou réglages modifiés). */
export function requestGrammarRecheck(): void {
  getCurrentEditor()?.commands.recheckGrammar()
}
