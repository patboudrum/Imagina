import type { Editor } from '@tiptap/core'

/**
 * Éditeur actuellement affiché : permet à la palette de commandes d'agir sur le texte sans que
 * l'éditeur ne soit passé de composant en composant.
 */
let current: Editor | null = null

export function setCurrentEditor(editor: Editor | null): void {
  current = editor
}

export function getCurrentEditor(): Editor | null {
  return current && !current.isDestroyed ? current : null
}
