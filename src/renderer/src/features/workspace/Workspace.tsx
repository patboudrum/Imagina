import { useTranslation } from 'react-i18next'
import { PanelRight } from 'lucide-react'
import { useUiStore } from '@renderer/store/ui-store'
import { SECTION_ICONS } from './sections'
import { Sidebar } from './Sidebar'
import './workspace.css'

export function Workspace(): React.JSX.Element {
  const { t } = useTranslation()
  const section = useUiStore((s) => s.section)
  const inspectorOpen = useUiStore((s) => s.inspectorOpen)
  const toggleInspector = useUiStore((s) => s.toggleInspector)
  const openPalette = useUiStore((s) => s.openPalette)
  const Icon = SECTION_ICONS[section]

  return (
    <div className="workspace" data-testid="workspace">
      <Sidebar />

      <aside className="nav-panel" aria-label={t(`sections.${section}.navTitle`)}>
        <h2 className="panel-title">{t(`sections.${section}.navTitle`)}</h2>
        <p className="panel-empty">{t('panels.navEmpty')}</p>
      </aside>

      <main className="stage" aria-labelledby="section-title">
        <header className="stage__header">
          <h1 id="section-title" className="stage__title" data-testid="section-title">
            {t(`sections.${section}.title`)}
          </h1>
          <div className="stage__tools">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={openPalette}
              aria-label={t('palette.open')}
              title={`${t('palette.open')} (Ctrl+K)`}
            >
              Ctrl+K
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={toggleInspector}
              aria-label={t('panels.toggleInspector')}
              aria-pressed={inspectorOpen}
              title={t('panels.toggleInspector')}
              data-testid="toggle-inspector"
            >
              <PanelRight size={18} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="empty-state">
          <Icon size={44} strokeWidth={1.25} aria-hidden="true" />
          <h2 className="empty-state__title">{t(`sections.${section}.emptyTitle`)}</h2>
          <p className="empty-state__text">{t(`sections.${section}.emptyText`)}</p>
        </div>
      </main>

      {inspectorOpen && (
        <aside className="inspector" aria-label={t('panels.inspector')} data-testid="inspector">
          <h2 className="panel-title">{t('panels.inspector')}</h2>
          <p className="panel-empty">{t('panels.inspectorEmpty')}</p>
        </aside>
      )}

      <footer className="statusbar">
        <span>{t('status.noProject')}</span>
        <span>{t('status.words', { count: 0 })}</span>
      </footer>
    </div>
  )
}
