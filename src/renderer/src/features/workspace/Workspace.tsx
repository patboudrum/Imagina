import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize2, PanelRight, Search, ShieldCheck, X } from 'lucide-react'
import { CartableStage } from '@renderer/features/cartable/CartableStage'
import { NodeInspector } from '@renderer/features/cartable/NodeInspector'
import { OutlinePanel } from '@renderer/features/cartable/OutlinePanel'
import { ViewSwitcher } from '@renderer/features/cartable/ViewSwitcher'
import { GrammarDialog } from '@renderer/features/editor/GrammarDialog'
import { toggleFocusMode } from '@renderer/features/focus/focus-actions'
import { FocusBar } from '@renderer/features/focus/FocusBar'
import { FocusController } from '@renderer/features/focus/FocusController'
import { FocusHud } from '@renderer/features/focus/FocusHud'
import '@renderer/features/focus/focus.css'
import { useShortcutLabel, withShortcut } from '@renderer/features/commands/use-shortcut-label'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { ErrorBanner } from '@renderer/features/project/ErrorBanner'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'
import { EntityInspector } from '@renderer/features/world/EntityInspector'
import { WorldNav } from '@renderer/features/world/WorldNav'
import { WorldStage } from '@renderer/features/world/WorldStage'
import { ImportDialog } from '@renderer/features/import/ImportDialog'
import { SearchPanel } from '@renderer/features/search/SearchPanel'
import { ExportNav } from '@renderer/features/export/ExportNav'
import { ExportStage } from '@renderer/features/export/ExportStage'
import { SettingsNav } from '@renderer/features/settings/SettingsNav'
import { SettingsStage } from '@renderer/features/settings/SettingsStage'
import { StatsNav } from '@renderer/features/stats/StatsNav'
import { StatsStage } from '@renderer/features/stats/StatsStage'
import { ReferenceToggle } from '@renderer/features/research/ReferenceToggle'
import { ResearchInspector } from '@renderer/features/research/ResearchInspector'
import { ResearchNav } from '@renderer/features/research/ResearchNav'
import { ResearchStage } from '@renderer/features/research/ResearchStage'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useResearchStore } from '@renderer/store/research-store'
import { useImportStore } from '@renderer/store/import-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useExportStore } from '@renderer/store/export-store'
import { useSettingsStore } from '@renderer/store/settings-store'
import { useStatsStore } from '@renderer/store/stats-store'
import { useWorldStore } from '@renderer/store/world-store'
import { SECTION_ICONS } from './sections'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import './workspace.css'
import '../project/project.css'

function RecoveryBanner(): React.JSX.Element | null {
  const { t } = useTranslation()
  const recovery = useProjectStore((s) => s.project?.recovery)
  const dismissed = useProjectStore((s) => s.recoveryDismissed)
  const dismiss = useProjectStore((s) => s.dismissRecovery)
  if (!recovery || recovery.kind === 'none' || dismissed) return null
  return (
    <div className="banner banner--info" role="status" data-testid="recovery-banner">
      <ShieldCheck size={16} aria-hidden="true" />
      <span>
        {recovery.kind === 'unclean-shutdown'
          ? t('recovery.unclean')
          : t('recovery.restored', { backup: recovery.backup })}
      </span>
      <button
        type="button"
        className="banner__close"
        onClick={dismiss}
        aria-label={t('common.close')}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

export function Workspace(): React.JSX.Element {
  const { t } = useTranslation()
  const section = useUiStore((s) => s.section)
  const inspectorOpen = useUiStore((s) => s.inspectorOpen)
  const toggleInspector = useUiStore((s) => s.toggleInspector)
  const openPalette = useUiStore((s) => s.openPalette)
  const openSearch = useSearchStore((s) => s.openPanel)
  const focusMode = useUiStore((s) => s.focusMode)
  const focusBackground = useFocusSettings((s) => s.background)
  const hasProject = useProjectStore((s) => s.project !== null)
  const Icon = SECTION_ICONS[section]
  const focusKey = useShortcutLabel('toggle-focus-mode')
  const searchKey = useShortcutLabel('search-project')
  const paletteKey = useShortcutLabel('palette')

  const isCartable = section === 'cartable' && hasProject
  const isWorld = section === 'monde' && hasProject
  const isResearch = section === 'recherche' && hasProject
  const isStats = section === 'statistiques' && hasProject
  const isExport = section === 'export' && hasProject
  const isSettings = section === 'parametres'
  const cartableView = useCartableStore((s) => s.view)
  const loadWorld = useWorldStore((s) => s.load)
  const loadResearch = useResearchStore((s) => s.load)

  // Recherches enregistrées du projet ; la recherche en cours ne survit pas à la fermeture du projet.
  const projectPath = useProjectStore((s) => s.project?.path)
  useEffect(() => {
    if (!projectPath) return
    void useSearchStore.getState().loadSaved()
    return () => {
      useSearchStore.getState().reset()
      useStatsStore.getState().reset()
      useExportStore.getState().reset()
      useSettingsStore.getState().reset()
      void useImportStore.getState().close()
    }
  }, [projectPath])

  // Les décomptes de scènes dépendent du texte écrit entre-temps : relus en entrant dans le Monde.
  useEffect(() => {
    if (isWorld) void loadWorld()
  }, [isWorld, loadWorld])

  // Les liens d'un document peuvent avoir disparu avec une scène supprimée : relus en entrant dans la Recherche.
  useEffect(() => {
    if (isResearch) void loadResearch()
  }, [isResearch, loadResearch])

  return (
    <div
      className="workspace"
      data-testid="workspace"
      data-focus={focusMode}
      data-focus-bg={focusMode && focusBackground !== 'theme' ? focusBackground : undefined}
    >
      <Sidebar />

      <aside className="nav-panel" aria-label={t(`sections.${section}.navTitle`)}>
        <h2 className="panel-title">{t(`sections.${section}.navTitle`)}</h2>
        {isCartable ? (
          <OutlinePanel />
        ) : isWorld ? (
          <WorldNav />
        ) : isResearch ? (
          <ResearchNav />
        ) : isStats ? (
          <StatsNav />
        ) : isExport ? (
          <ExportNav />
        ) : isSettings ? (
          <SettingsNav />
        ) : (
          <p className="panel-empty">{t('panels.navEmpty')}</p>
        )}
      </aside>

      <main className="stage" aria-labelledby="section-title">
        <header className="stage__header">
          <h1 id="section-title" className="stage__title" data-testid="section-title">
            {t(`sections.${section}.title`)}
          </h1>
          {isCartable && <ViewSwitcher />}
          <div className="stage__tools">
            {isCartable && cartableView === 'write' && <ReferenceToggle />}
            {isCartable && cartableView === 'write' && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={toggleFocusMode}
                aria-label={t('focus.enter')}
                title={withShortcut(t('focus.enter'), focusKey)}
                data-testid="enter-focus"
              >
                <Maximize2 size={18} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => openSearch()}
              aria-label={t('search.open')}
              title={withShortcut(t('search.open'), searchKey)}
              data-testid="open-search"
            >
              <Search size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={openPalette}
              aria-label={t('palette.open')}
              title={withShortcut(t('palette.open'), paletteKey)}
            >
              {paletteKey ?? t('palette.openShort')}
            </button>
            {!isExport && !isSettings && (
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
            )}
          </div>
        </header>
        <RecoveryBanner />
        <ErrorBanner />
        {isCartable ? (
          <CartableStage />
        ) : isWorld ? (
          <WorldStage />
        ) : isResearch ? (
          <ResearchStage />
        ) : isStats ? (
          <StatsStage />
        ) : isExport ? (
          <ExportStage />
        ) : isSettings ? (
          <SettingsStage />
        ) : (
          <div className="empty-state">
            <Icon size={44} strokeWidth={1.25} aria-hidden="true" />
            <h2 className="empty-state__title">{t(`sections.${section}.emptyTitle`)}</h2>
            <p className="empty-state__text">{t(`sections.${section}.emptyText`)}</p>
          </div>
        )}
      </main>

      {inspectorOpen && !isExport && !isSettings && (
        <aside className="inspector" aria-label={t('panels.inspector')} data-testid="inspector">
          <h2 className="panel-title">{t('panels.inspector')}</h2>
          {isCartable ? (
            <NodeInspector />
          ) : isWorld ? (
            <EntityInspector />
          ) : isResearch ? (
            <ResearchInspector />
          ) : (
            <p className="panel-empty">{t('panels.inspectorEmpty')}</p>
          )}
        </aside>
      )}

      <StatusBar />
      <GrammarDialog />
      <ImportDialog />
      {!focusMode && <SearchPanel />}
      <FocusController />
      {focusMode && <FocusBar />}
      {focusMode && <FocusHud />}
    </div>
  )
}
