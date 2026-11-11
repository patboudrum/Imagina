import { isPlainFormat, type ExportFormat, type ExportMode, type ExportStyle } from '@shared/export'

/**
 * Ce qui a un sens selon le format et le mode : l'interface ne montre que les réglages qui
 * changent vraiment le résultat (jamais un réglage ignoré en silence).
 */

export type StyleField = keyof ExportStyle

const PAGED: readonly StyleField[] = [
  'fontFamily',
  'fontSize',
  'lineHeight',
  'justify',
  'paragraphIndent',
  'pageSize',
  'marginMm',
  'pageNumbers',
  'runningHeader',
  'chapterStyle',
  'chapterPageBreak',
  'sceneSeparator',
  'frenchTypography'
]

const FIELDS: Record<ExportFormat, readonly StyleField[]> = {
  pdf: PAGED,
  docx: PAGED,
  html: [
    'fontFamily',
    'fontSize',
    'lineHeight',
    'justify',
    'paragraphIndent',
    'chapterStyle',
    'sceneSeparator',
    'frenchTypography'
  ],
  epub: [
    'fontFamily',
    'lineHeight',
    'justify',
    'paragraphIndent',
    'chapterStyle',
    'sceneSeparator',
    'frenchTypography'
  ],
  txt: ['chapterStyle', 'sceneSeparator', 'frenchTypography'],
  md: ['chapterStyle', 'sceneSeparator', 'frenchTypography']
}

/** Réglages de mise en page proposés. En brouillon la mise en forme est imposée : seule la taille de page reste. */
export function styleFields(format: ExportFormat, mode: ExportMode): readonly StyleField[] {
  if (mode === 'draft') return format === 'pdf' || format === 'docx' ? ['pageSize'] : []
  return FIELDS[format]
}

/** Formats avec une page de titre, un sommaire et une couverture possibles. */
export function supportsCover(format: ExportFormat): boolean {
  return !isPlainFormat(format)
}
