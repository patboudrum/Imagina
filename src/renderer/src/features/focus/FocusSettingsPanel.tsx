import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RangeField } from '@renderer/features/editor/RangeField'
import { formatNumber } from '@renderer/lib/format'
import { EDITOR_FONTS, EDITOR_LIMITS, type EditorFont } from '@renderer/lib/editor-settings'
import {
  FOCUS_BACKGROUNDS,
  FOCUS_LEVELS,
  type FocusBackground,
  type FocusLevel
} from '@renderer/lib/focus-settings'
import { parseGoalInput } from '@renderer/lib/goals'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useUiStore } from '@renderer/store/ui-store'
import { THEME_SOURCES, type ThemeSource } from '@shared/ipc'
import '../editor/editor.css'

interface Props {
  onClose: () => void
}

/** Objectif de mots pour la séance : saisie validée à la sortie du champ. */
function SessionGoalField(): React.JSX.Element {
  const { t } = useTranslation()
  const goal = useEditorSettings((s) => s.sessionGoal)
  const update = useEditorSettings((s) => s.update)
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (goal === null ? '' : formatNumber(goal))
  const invalid = draft !== null && parseGoalInput(draft) === undefined

  const commit = (): void => {
    if (draft === null) return
    const parsed = parseGoalInput(draft)
    setDraft(null)
    if (parsed !== undefined && parsed !== goal) update({ sessionGoal: parsed })
  }

  return (
    <div className="field-row">
      <label htmlFor="focus-goal">{t('focus.settings.sessionGoal')}</label>
      <input
        id="focus-goal"
        className="goal__input"
        inputMode="numeric"
        value={shown}
        placeholder={t('goals.none')}
        aria-invalid={invalid}
        data-testid="focus-session-goal"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.stopPropagation()
            setDraft(null)
          }
        }}
      />
    </div>
  )
}

/** Réglages du mode sans distraction : machine à écrire, focus, texte, fond, thème, sons, séance. */
export function FocusSettingsPanel({ onClose }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const focus = useFocusSettings()
  const editor = useEditorSettings()
  const themeSource = useUiStore((s) => s.themeSource)
  const setThemeSource = useUiStore((s) => s.setThemeSource)
  const ref = useRef<HTMLDivElement>(null)

  // Fermeture : Échap ou clic en dehors (le bouton qui l'ouvre gère lui-même sa bascule).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    const onPointer = (e: MouseEvent): void => {
      const target = e.target as HTMLElement
      if (
        ref.current &&
        !ref.current.contains(target) &&
        !target.closest('[data-focus-settings-button]')
      ) {
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [onClose])

  const L = EDITOR_LIMITS
  return (
    <div
      ref={ref}
      className="display-settings focus-settings"
      role="dialog"
      aria-label={t('focus.settings.title')}
      data-testid="focus-settings"
    >
      <h3 className="display-settings__title">{t('focus.settings.title')}</h3>

      <label className="check-row">
        <input
          type="checkbox"
          checked={focus.typewriter}
          data-testid="focus-typewriter"
          onChange={(e) => focus.update({ typewriter: e.target.checked })}
        />
        <span>
          {t('focus.settings.typewriter')}
          <small>{t('focus.settings.typewriterHint')}</small>
        </span>
      </label>

      <div className="field-row">
        <label htmlFor="focus-level">{t('focus.settings.level')}</label>
        <select
          id="focus-level"
          value={focus.focusLevel}
          data-testid="focus-level"
          onChange={(e) => focus.update({ focusLevel: e.target.value as FocusLevel })}
        >
          {FOCUS_LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(`focus.levels.${level}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="field-row">
        <label htmlFor="focus-font">{t('displaySettings.font')}</label>
        <select
          id="focus-font"
          value={editor.fontFamily}
          onChange={(e) => editor.update({ fontFamily: e.target.value as EditorFont })}
        >
          {EDITOR_FONTS.map((font) => (
            <option key={font} value={font}>
              {t(`displaySettings.fonts.${font}`)}
            </option>
          ))}
        </select>
      </div>
      <RangeField
        id="focus-size"
        label={t('displaySettings.size')}
        value={editor.fontSize}
        display={`${editor.fontSize} px`}
        limits={L.fontSize}
        onChange={(fontSize) => editor.update({ fontSize })}
      />
      <RangeField
        id="focus-width"
        label={t('displaySettings.columnWidth')}
        value={editor.columnWidth}
        display={t('displaySettings.chars', { count: editor.columnWidth })}
        limits={L.columnWidth}
        onChange={(columnWidth) => editor.update({ columnWidth })}
      />

      <div className="field-row">
        <label htmlFor="focus-theme">{t('focus.settings.theme')}</label>
        <select
          id="focus-theme"
          value={themeSource}
          onChange={(e) => setThemeSource(e.target.value as ThemeSource)}
        >
          {THEME_SOURCES.map((source) => (
            <option key={source} value={source}>
              {t(`theme.${source}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="field-row">
        <label htmlFor="focus-background">{t('focus.settings.background')}</label>
        <select
          id="focus-background"
          value={focus.background}
          data-testid="focus-background"
          onChange={(e) => focus.update({ background: e.target.value as FocusBackground })}
        >
          {FOCUS_BACKGROUNDS.map((background) => (
            <option key={background} value={background}>
              {t(`focus.backgrounds.${background}`)}
            </option>
          ))}
        </select>
      </div>

      <SessionGoalField />

      <label className="check-row">
        <input
          type="checkbox"
          checked={focus.showCounter}
          data-testid="focus-counter-toggle"
          onChange={(e) => focus.update({ showCounter: e.target.checked })}
        />
        <span>{t('focus.settings.counter')}</span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={focus.sounds}
          data-testid="focus-sounds"
          onChange={(e) => focus.update({ sounds: e.target.checked })}
        />
        <span>
          {t('focus.settings.sounds')}
          <small>{t('focus.settings.soundsHint')}</small>
        </span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={focus.fullscreen}
          data-testid="focus-fullscreen"
          onChange={(e) => focus.update({ fullscreen: e.target.checked })}
        />
        <span>
          {t('focus.settings.fullscreen')}
          <small>{t('focus.settings.fullscreenHint')}</small>
        </span>
      </label>

      <button type="button" className="btn btn--ghost" onClick={focus.reset}>
        {t('focus.settings.reset')}
      </button>
    </div>
  )
}
