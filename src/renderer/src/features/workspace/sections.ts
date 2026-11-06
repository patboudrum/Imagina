import { BookOpen, ChartColumn, Download, Globe, Search, Settings } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { SectionId } from '@shared/sections'

/** Icône de chaque section (jeu d'icônes unique : lucide). */
export const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  cartable: BookOpen,
  monde: Globe,
  recherche: Search,
  statistiques: ChartColumn,
  export: Download,
  parametres: Settings
}

export const PRIMARY_SECTIONS: readonly SectionId[] = [
  'cartable',
  'monde',
  'recherche',
  'statistiques'
]
export const SECONDARY_SECTIONS: readonly SectionId[] = ['export', 'parametres']
