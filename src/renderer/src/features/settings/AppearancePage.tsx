import { useTranslation } from 'react-i18next'
import { THEME_SOURCES, type ThemeSource } from '@shared/ipc'
import { useUiStore } from '@renderer/store/ui-store'
import { SettingRow } from './SettingRow'

/** Apparence : thème de l'application (clair, sombre ou celui du système). */
export function AppearancePage(): React.JSX.Element {
  const { t } = useTranslation()
  const themeSource = useUiStore((s) => s.themeSource)
  const setThemeSource = useUiStore((s) => s.setThemeSource)
  return (
    <section className="settings-card" aria-labelledby="settings-appearance">
      <h2 id="settings-appearance" className="settings-card__title">
        {t('settings.appearance.title')}
      </h2>
      <SettingRow
        label={t('settings.appearance.theme')}
        hint={t('settings.appearance.themeHint')}
        htmlFor="settings-theme"
      >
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
    </section>
  )
}
