import {
  File,
  FileText,
  Image as ImageIcon,
  Link2,
  Quote,
  ScrollText,
  StickyNote
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ResearchKind } from '@shared/research'

/** Icône de chaque type de document (jeu d'icônes unique : lucide). */
export const KIND_ICONS: Record<ResearchKind, LucideIcon> = {
  note: StickyNote,
  url: Link2,
  quote: Quote,
  image: ImageIcon,
  pdf: ScrollText,
  text: FileText,
  docx: FileText,
  file: File
}
