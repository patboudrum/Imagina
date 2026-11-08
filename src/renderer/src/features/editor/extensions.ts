import { getSchema, type Extensions } from '@tiptap/core'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import type { Schema } from '@tiptap/pm/model'
import { FrenchTypography } from './french-typography-extension'
import { Focus, type FocusOptions } from './focus-extension'
import { GrammarCheck, type GrammarOptions } from './grammar-extension'
import { Mention, type MentionOptions } from './mention-extension'
import { SceneBreak } from './scene-break'

export interface EditorExtensionsOptions {
  placeholder?: string
  isFrenchTypographyEnabled?: () => boolean
  /** Correction française : absente, aucun soulignement (tests, calcul du schéma). */
  grammar?: Partial<GrammarOptions>
  /** Liens vers les fiches du Monde. La marque est TOUJOURS dans le schéma (un texte qui en contient ne doit jamais être mal lu) ; sans options, elle est inerte. */
  mention?: Partial<MentionOptions>
  /** Mode sans distraction (focus et machine à écrire) : absent, l'éditeur n'a aucun effet de ce genre. */
  focus?: Partial<FocusOptions>
}

/**
 * Schéma de l'éditeur : gras, italique, souligné, titres (3 niveaux), citations, listes,
 * saut de ligne, séparateur de scène, lien vers une fiche du Monde (marque). Historique d'annulation illimité.
 * Les notes de bas de page et commentaires viendront avec leurs phases.
 */
export function createEditorExtensions(options: EditorExtensionsOptions = {}): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      code: false,
      codeBlock: false,
      horizontalRule: false,
      strike: false,
      link: false,
      undoRedo: { depth: Number.MAX_SAFE_INTEGER, newGroupDelay: 500 }
    }),
    SceneBreak,
    Mention.configure(options.mention ?? {}),
    FrenchTypography.configure({
      isEnabled: options.isFrenchTypographyEnabled ?? ((): boolean => true)
    }),
    Placeholder.configure({ placeholder: options.placeholder ?? '' }),
    ...(options.grammar ? [GrammarCheck.configure(options.grammar)] : []),
    ...(options.focus ? [Focus.configure(options.focus)] : [])
  ]
}

let cachedSchema: Schema | null = null

/** Schéma ProseMirror de l'éditeur (sans instancier d'éditeur). */
export function editorSchema(): Schema {
  cachedSchema ??= getSchema(createEditorExtensions())
  return cachedSchema
}
