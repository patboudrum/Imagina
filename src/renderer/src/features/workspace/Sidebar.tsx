import { useTranslation } from 'react-i18next'
import { House } from 'lucide-react'
import type { SectionId } from '@shared/sections'
import { ThemeToggle } from '@renderer/components/ThemeToggle'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'
import { PRIMARY_SECTIONS, SECONDARY_SECTIONS, SECTION_ICONS } from './sections'

function SidebarButton({ id }: { id: SectionId }): React.JSX.Element {
  const { t } = useTranslation()
  const current = useUiStore((s) => s.section)
  const setSection = useUiStore((s) => s.setSection)
  const Icon = SECTION_ICONS[id]
  const active = current === id

  return (
    <button
      type="button"
      className={`sidebar__btn${active ? ' sidebar__btn--active' : ''}`}
      aria-label={t(`nav.${id}`)}
      title={t(`nav.${id}`)}
      aria-current={active ? 'page' : undefined}
      data-testid={`nav-${id}`}
      onClick={() => setSection(id)}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  )
}

export function Sidebar(): React.JSX.Element {
  const { t } = useTranslation()
  // Fermeture complète : enregistre ce qui est en attente, ferme le projet côté données, revient à l'accueil.
  const closeProject = useProjectStore((s) => s.closeProject)

  return (
    <nav className="sidebar" aria-label={t('nav.label')}>
      <div className="sidebar__group">
        {PRIMARY_SECTIONS.map((id) => (
          <SidebarButton key={id} id={id} />
        ))}
      </div>
      <div className="sidebar__group">
        {SECONDARY_SECTIONS.map((id) => (
          <SidebarButton key={id} id={id} />
        ))}
        <ThemeToggle className="sidebar__btn" />
        <button
          type="button"
          className="sidebar__btn"
          aria-label={t('nav.closeProject')}
          title={t('nav.closeProject')}
          data-testid="close-project"
          onClick={() => void closeProject()}
        >
          <House size={20} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
