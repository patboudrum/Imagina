import type { JSONContent } from '@tiptap/core'
import { Node as PmNode } from '@tiptap/pm/model'
import { docToPlainText, textToDocJson } from '@shared/prosemirror-text'
import { editorSchema } from './extensions'

export interface LoadedSceneDoc {
  doc: JSONContent
  /**
   * Vrai si le document stocké n'a pas pu être lu tel quel (structure inconnue) : l'éditeur
   * affiche alors son texte brut et prévient l'auteur plutôt que d'afficher une page vide.
   */
  degraded: boolean
}

/**
 * Prépare le contenu stocké pour l'éditeur. Un document que le schéma ne comprend pas ne doit
 * JAMAIS devenir une page blanche modifiable (la prochaine frappe écraserait le texte).
 */
export function loadSceneDoc(contentJson: string): LoadedSceneDoc {
  try {
    const json = JSON.parse(contentJson) as JSONContent
    PmNode.fromJSON(editorSchema(), json).check()
    return { doc: json, degraded: false }
  } catch {
    const text = docToPlainText(contentJson)
    return { doc: JSON.parse(textToDocJson(text)) as JSONContent, degraded: true }
  }
}
