/** Sections de l'espace de travail (barre latérale). */
export const SECTION_IDS = [
  'cartable',
  'monde',
  'recherche',
  'statistiques',
  'export',
  'parametres'
] as const

export type SectionId = (typeof SECTION_IDS)[number]

export function isSectionId(value: unknown): value is SectionId {
  return typeof value === 'string' && (SECTION_IDS as readonly string[]).includes(value)
}
