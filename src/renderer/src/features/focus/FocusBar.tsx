import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlignVerticalJustifyCenter, Focus, Minimize2, SlidersHorizontal } from 'lucide-react'
import { ThemeToggle } from '@renderer/components/ThemeToggle'
import { FOCUS_LEVELS } from '@renderer/lib/focus-settings'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'
import { exitFocusMode } from './focus-actions'
import { FocusSettingsPanel } from './FocusSettingsPanel'
import { useIdleReveal } from './use-idle-reveal'

/**
 * Barre discrète du mode sans distraction : invisible tant que l'on écrit, elle réapparaît au
 * mouvement de la souris (ou au clavier, par Tab) et propose les réglages rapides et la sortie.
 */
export function FocusBar(): React.JSX.Element {
  const { t } = useTranslation()
  const active = useUiStore((s) => s.focusMode)
  const title = useProjectStore((s) => s.nodes.find((n) => n.id === s.selectedNodeId)?.title ?? '')
  const typewriter = useFocusSettings((s) => s.typewriter)
  const focusLevel = useFocusSettings((s) => s.focusLevel)
  const update = useFocusSettings((s) => s.update)
  const [panelOpen, setPanelOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focusedWithin, setFocusedWithin] = useState(false)
  const visible = useIdleReveal(active, panelOpen || hovered || focusedWithin)

  const cycleLevel = (): void => {
    const next = FOCUS_LEVELS[(FOCUS_LEVELS.indexOf(focusLevel) + 1) % FOCUS_LEVELS.length]
    update({ focusLevel: next ?? 'off' })
  }

  return (
    <div
      className="focus-bar"
      role="toolbar"
      aria-label={t('focus.bar.label')}
      data-visible={visible}
      data-testid="focus-bar"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocusedWithin(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocusedWithin(false)
      }}
    >
      <span className="focus-bar__title" data-testid="focus-title">
        {title}
      </span>
      <button
        type="button"
        className="tool-btn"
        aria-pressed={typewriter}
        aria-label={t('focus.bar.typewriter')}
        title={t('focus.bar.typewriter')}
        data-testid="focus-bar-typewriter"
        onClick={() => update({ typewriter: !typewriter })}
      >
        <AlignVerticalJustifyCenter size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="tool-btn"
        aria-pressed={focusLevel !== 'off'}
        aria-label={t('focus.bar.level', { level: t(`focus.levels.${focusLevel}`) })}
        title={t('focus.bar.level', { level: t(`focus.levels.${focusLevel}`) })}
        data-testid="focus-bar-level"
        onClick={cycleLevel}
      >
        <Focus size={16} aria-hidden="true" />
      </button>
      <ThemeToggle className="tool-btn" />
      <div className="display-settings-anchor">
        <button
          type="button"
          className={`tool-btn${panelOpen ? ' tool-btn--active' : ''}`}
          aria-expanded={panelOpen}
          aria-label={t('focus.bar.settings')}
          title={t('focus.bar.settings')}
          data-focus-settings-button=""
          data-testid="focus-bar-settings"
          onClick={() => setPanelOpen((open) => !open)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
        </button>
        {panelOpen && <FocusSettingsPanel onClose={() => setPanelOpen(false)} />}
      </div>
      <span className="editor-toolbar__sep" aria-hidden="true" />
      <button
        type="button"
        className="tool-btn"
        aria-label={t('focus.exit')}
        title={`${t('focus.exit')} (F11)`}
        data-testid="focus-exit"
        onClick={exitFocusMode}
      >
        <Minimize2 size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
