import type { BookWords } from './model'

/**
 * Mots écrits DANS les documents exportés (le contenu d'un export est en français, comme les
 * projets : `project.language` vaut « fr »). Distincts de l'interface (`fr.json`).
 */
export const EXPORT_WORDS = {
  chapter: 'Chapitre',
  untitled: 'Sans titre',
  by: 'par',
  toc: 'Table des matières',
  scene: 'Scène',
  synopsis: 'Synopsis',
  notes: 'Notes',
  status: 'Statut',
  draft: 'BROUILLON',
  cover: 'Couverture',
  titlePage: 'Page de titre'
} as const

export const BOOK_WORDS: BookWords = {
  chapter: EXPORT_WORDS.chapter,
  untitled: EXPORT_WORDS.untitled
}

/** Libellé d'une scène du brouillon : « Scène 3 — Titre » (selon ce qui est demandé). */
export function sceneLabel(
  number: number,
  title: string,
  showNumber: boolean,
  showTitle: boolean
): string {
  const clean = title.trim()
  const parts: string[] = []
  if (showNumber) parts.push(`${EXPORT_WORDS.scene} ${number}`)
  if (showTitle && clean) parts.push(clean)
  return parts.join(' — ')
}
