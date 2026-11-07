import { mergeAttributes, Node, nodeInputRule } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    sceneBreak: {
      /** Insère un séparateur de scène (« * * * ») à la position du curseur. */
      setSceneBreak: () => ReturnType
    }
  }
}

/**
 * Séparateur de scène : bloc sans contenu affiché « * * * ». Le type `sceneBreak` est connu de
 * `shared/prosemirror-text.ts` (extraction de texte) : les deux doivent rester alignés.
 */
export const SceneBreak = Node.create({
  name: 'sceneBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    // Une règle horizontale collée depuis l'extérieur devient un séparateur de scène.
    return [{ tag: 'div[data-scene-break]' }, { tag: 'hr' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-scene-break': '', role: 'separator' })]
  },

  addCommands() {
    return {
      setSceneBreak:
        () =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name }, { type: 'paragraph' }])
    }
  },

  addKeyboardShortcuts() {
    return { 'Mod-Alt-Enter': () => this.editor.commands.setSceneBreak() }
  },

  addInputRules() {
    // « *** » puis espace en début de paragraphe.
    return [nodeInputRule({ find: /^\*\*\*\s$/u, type: this.type })]
  }
})
