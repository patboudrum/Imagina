import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize2, PanelRight, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { CartableStage } from '@renderer/features/cartable/CartableStage'
import { NodeInspector } from '@renderer/features/cartable/NodeInspector'
import { OutlinePanel } from '@renderer/features/cartable/OutlinePanel'
import { ViewSwitcher } from '@renderer/features/cartable/ViewSwitcher'
import { toggleFocusMode } from '@renderer/features/focus/focus-actions'
import { FocusController } from '@renderer/features/focus/FocusController'
import { useShortcutLabel, withShortcut } from '@renderer/features/commands/use-shortcut-label'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { ErrorBanner } from '@renderer/features/project/ErrorBanner'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'
import { ReferenceToggle } from '@renderer/features/research/ReferenceToggle'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useResearchStore } from '@renderer/store/research-store'
import { useImportStore } from '@renderer/store/import-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useExportStore } from '@renderer/store/export-store'
import { useAiAssistStore } from '@renderer/store/ai-assist-store'
import { useAiStore } from '@renderer/store/ai-store'
import { useSettingsStore } from '@renderer/store/settings-store'
import { useStatsStore } from '@renderer/store/stats-store'
import { useWorldStore } from '@renderer/store/world-store'
import {
  AiAssistDialog,
  AiDialog,
  EntityInspector,
  ExportNav,
  ExportStage,
  FocusBar,
  FocusHud,
  GrammarDialog,
  ImportDialog,
  ResearchInspector,
  ResearchNav,
  ResearchStage,
  SearchPanel,
  SettingsNav,
  SettingsStage,
  StatsNav,
  StatsStage,
  WorldNav,
  WorldStage
} from './lazy-parts'
import { SECTION_ICONS } from './sections'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import '@renderer/features/focus/focus.css'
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

/** Liens d'évitement : premiers éléments de la page, visibles seulement quand ils ont le focus. */
function SkipLinks(): React.JSX.Element {
  const { t } = useTranslation()
  const go =
    (id: string) =>
    (event: React.MouseEvent): void => {
      event.preventDefault()
      const target = document.getElementById(id)
      if (!target) return
      // Dans la navigation, on va au premier contrôle ; ailleurs, à la zone elle-même.
      const first =
        id === 'nav-panel' ? target.querySelector<HTMLElement>('button, a, input') : null
      ;(first ?? target).focus()
    }
  return (
    <div className="skip-links">
      <a className="skip-link" href="#stage" onClick={go('stage')} data-testid="skip-to-content">
        {t('a11y.skipToContent')}
      </a>
      <a className="skip-link" href="#nav-panel" onClick={go('nav-panel')}>
        {t('a11y.skipToNav')}
      </a>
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
  const aiAvailable = useAiStore(
    (s) => s.state !== null && s.state.blocked === null && s.state.projectEnabled !== null
  )
  const openAi = useAiStore((s) => s.openDialog)

  const isCartable = section === 'cartable' && hasProject
  const isWorld = section === 'monde' && hasProject
  const isResearch = section === 'recherche' && hasProject
  const isStats = section === 'statistiques' && hasProject
  const isExport = section === 'export' && hasProject
  const isSettings = section === 'parametres'
  const cartableView = useCartableStore((s) => s.view)
  const loadWorld = useWorldStore((s) => s.load)
  const loadResearch = useResearchStore((s) => s.load)

  // Changement de section : le focus passe au titre de la zone (lecteur d'écran : « Monde, titre
  // de niveau 1 »), et non à la première entrée de la page. Pas au premier affichage.
  const previousSection = useRef(section)
  useEffect(() => {
    if (previousSection.current === section) return
    previousSection.current = section
    if (useUiStore.getState().focusMode) return
    document.getElementById('section-title')?.focus({ preventScroll: true })
  }, [section])

  // Recherches enregistrées du projet ; la recherche en cours ne survit pas à la fermeture du projet.
  const projectPath = useProjectStore((s) => s.project?.path)
  useEffect(() => {
    if (!projectPath) return
    void useSearchStore.getState().loadSaved()
    void useAiStore.getState().load()
    return () => {
      useAiAssistStore.getState().reset()
      useAiStore.getState().reset()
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
      <SkipLinks />
      <Sidebar />

      <aside
        className="nav-panel"
        id="nav-panel"
        tabIndex={-1}
        aria-label={t(`sections.${section}.navTitle`)}
      >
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

      <main className="stage" id="stage" tabIndex={-1} aria-labelledby="section-title">
        <header className="stage__header">
          <h1 id="section-title" className="stage__title" tabIndex={-1} data-testid="section-title">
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
            {aiAvailable && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={openAi}
                aria-label={t('palette.aiAssistant')}
                title={t('palette.aiAssistant')}
                data-testid="open-ai"
              >
                <Sparkles size={18} aria-hidden="true" />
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
              // Le nom accessible contient le texte visible (« Ctrl+K ») : exigence WCAG 2.5.3.
              aria-label={paletteKey ? `${paletteKey} – ${t('palette.open')}` : t('palette.open')}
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
      <AiDialog />
      <AiAssistDialog />
      <ImportDialog />
      {!focusMode && <SearchPanel />}
      <FocusController />
      {focusMode && <FocusBar />}
      {focusMode && <FocusHud />}
    </div>
  )
}
