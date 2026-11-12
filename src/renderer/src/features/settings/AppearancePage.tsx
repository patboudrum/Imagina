import { useTranslation } from 'react-i18next'
import { THEME_SOURCES, type ThemeSource } from '@shared/ipc'
import { UI_SCALE_LIMITS } from '@renderer/lib/appearance'
import { RangeField } from '@renderer/features/editor/RangeField'
import { useUiStore } from '@renderer/store/ui-store'
import { SettingRow, ToggleRow } from './SettingRow'

/** Apparence : thème de l'application (clair, sombre ou celui du système). */
export function AppearancePage(): React.JSX.Element {
  const { t } = useTranslation()
  const themeSource = useUiStore((s) => s.themeSource)
  const setThemeSource = useUiStore((s) => s.setThemeSource)
  const uiScale = useUiStore((s) => s.uiScale)
  const highContrast = useUiStore((s) => s.highContrast)
  const reduceMotion = useUiStore((s) => s.reduceMotion)
  const setAppearance = useUiStore((s) => s.setAppearance)
  return (
    <section className="settings-card" aria-labelledby="settings-appearance">
      <h2 id="settings-appearance" className="settings-card__title">
        {t('settings.appearance.title')}
      </h2>
      <SettingRow label={t('settings.appearance.theme')} hint={t('settings.appearance.themeHint')}>
        <div className="seg" role="group" aria-label={t('settings.appearance.theme')}>
          {THEME_SOURCES.map((source: ThemeSource) => (
            <button
              key={source}
              type="button"
              className={`seg__btn${themeSource === source ? ' seg__btn--on' : ''}`}
              aria-pressed={themeSource === source}
              onClick={() => setThemeSource(source)}
              data-testid={`settings-theme-${source}`}
            >
              {t(`theme.${source}`)}
            </button>
          ))}
        </div>
      </SettingRow>

      <div className="settings-ranges">
        <RangeField
          id="set-ui-scale"
          label={t('settings.appearance.scale')}
          value={uiScale}
          display={`${uiScale} %`}
          limits={UI_SCALE_LIMITS}
          onChange={(value) => setAppearance({ uiScale: value })}
        />
      </div>
      <p className="settings-hint">{t('settings.appearance.scaleHint')}</p>

      <ToggleRow
        id="set-contrast"
        label={t('settings.appearance.contrast')}
        hint={t('settings.appearance.contrastHint')}
        checked={highContrast}
        testId="settings-contrast"
        onChange={(value) => setAppearance({ highContrast: value })}
      />
      <ToggleRow
        id="set-motion"
        label={t('settings.appearance.motion')}
        hint={t('settings.appearance.motionHint')}
        checked={reduceMotion}
        testId="settings-motion"
        onChange={(value) => setAppearance({ reduceMotion: value })}
      />

      <button
        type="button"
        className="btn settings-reset"
        onClick={() => setAppearance({ uiScale: 100, highContrast: false, reduceMotion: false })}
      >
        {t('settings.appearance.reset')}
      </button>
    </section>
  )
}
