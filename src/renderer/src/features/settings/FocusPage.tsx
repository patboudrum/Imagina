import { useTranslation } from 'react-i18next'
import {
  FOCUS_BACKGROUNDS,
  FOCUS_LEVELS,
  type FocusBackground,
  type FocusLevel
} from '@renderer/lib/focus-settings'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { SettingRow, ToggleRow } from './SettingRow'

/** Mode sans distraction : machine à écrire, focus, fond, sons, compteur, plein écran. */
export function FocusPage(): React.JSX.Element {
  const { t } = useTranslation()
  const focus = useFocusSettings()
  return (
    <section className="settings-card" aria-labelledby="settings-focus">
      <h2 id="settings-focus" className="settings-card__title">
        {t('settings.focus.title')}
      </h2>
      <p className="settings-card__intro">{t('settings.focus.intro')}</p>

      <ToggleRow
        id="set-typewriter"
        label={t('focus.settings.typewriter')}
        hint={t('focus.settings.typewriterHint')}
        checked={focus.typewriter}
        testId="settings-typewriter"
        onChange={(typewriter) => focus.update({ typewriter })}
      />
      <SettingRow htmlFor="set-focus-level" label={t('focus.settings.level')}>
        <select
          id="set-focus-level"
          value={focus.focusLevel}
          data-testid="settings-focus-level"
          onChange={(e) => focus.update({ focusLevel: e.target.value as FocusLevel })}
        >
          {FOCUS_LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(`focus.levels.${level}`)}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow htmlFor="set-focus-bg" label={t('focus.settings.background')}>
        <select
          id="set-focus-bg"
          value={focus.background}
          onChange={(e) => focus.update({ background: e.target.value as FocusBackground })}
        >
          {FOCUS_BACKGROUNDS.map((background) => (
            <option key={background} value={background}>
              {t(`focus.backgrounds.${background}`)}
            </option>
          ))}
        </select>
      </SettingRow>
      <ToggleRow
        id="set-focus-counter"
        label={t('focus.settings.counter')}
        checked={focus.showCounter}
        onChange={(showCounter) => focus.update({ showCounter })}
      />
      <ToggleRow
        id="set-focus-sounds"
        label={t('focus.settings.sounds')}
        hint={t('focus.settings.soundsHint')}
        checked={focus.sounds}
        onChange={(sounds) => focus.update({ sounds })}
      />
      <ToggleRow
        id="set-focus-fullscreen"
        label={t('focus.settings.fullscreen')}
        hint={t('focus.settings.fullscreenHint')}
        checked={focus.fullscreen}
        onChange={(fullscreen) => focus.update({ fullscreen })}
      />

      <button type="button" className="btn settings-reset" onClick={focus.reset}>
        {t('focus.settings.reset')}
      </button>
    </section>
  )
}
