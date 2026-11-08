/** L'événement vient-il du texte de l'éditeur ? (la cible peut être `window` ou `document`) */
export function isInEditorText(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('.tiptap') !== null
}
