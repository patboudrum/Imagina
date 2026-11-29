import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { DEFAULT_EDITOR_SETTINGS } from '@renderer/lib/editor-settings'
import { DEFAULT_APPEARANCE } from '@renderer/lib/appearance'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useShortcuts } from '@renderer/store/shortcuts-store'
import { useUiStore } from '@renderer/store/ui-store'
import type { AppInfo } from '@shared/ipc'
import { SettingRow } from './SettingRow'

/** À propos et remise à zéro des réglages d'interface (jamais le contenu d'un projet). */
export function AboutPage(): React.JSX.Element {
  const { t } = useTranslation()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    let alive = true
    void window.imagina?.getAppInfo().then((value) => {
      if (alive) setInfo(value)
    })
    return () => {
      alive = false
    }
  }, [])

  const resetAll = (): void => {
    useEditorSettings.setState({ ...DEFAULT_EDITOR_SETTINGS })
    useFocusSettings.getState().reset()
    useShortcuts.getState().resetAll()
    useUiStore.getState().setThemeSource('system')
    useUiStore.getState().setAppearance(DEFAULT_APPEARANCE)
    setConfirming(false)
  }

  return (
    <section className="settings-card" aria-labelledby="settings-about">
      <h2 id="settings-about" className="settings-card__title">
        {t('settings.about.title')}
      </h2>
      <p className="settings-card__intro">{t('settings.about.intro')}</p>
      <SettingRow label={t('settings.about.version')}>
        <span data-testid="settings-version">{info ? `${info.name} ${info.version}` : '…'}</span>
      </SettingRow>
      <SettingRow label={t('settings.about.platform')}>
        <span>{info?.platform ?? '…'}</span>
      </SettingRow>
      <SettingRow label={t('settings.about.license')} hint={t('settings.about.licenseHint')}>
        <button
          type="button"
          className="btn"
          onClick={() => void window.imagina?.showLicenses()}
          data-testid="settings-licenses"
        >
          {t('settings.about.licenseOpen')}
        </button>
      </SettingRow>
      <SettingRow label={t('settings.about.resetTitle')} hint={t('settings.about.resetHint')}>
        <button
          type="button"
          className="btn"
          onClick={() => setConfirming(true)}
          data-testid="settings-reset-all"
        >
          {t('settings.about.reset')}
        </button>
      </SettingRow>
      {confirming && (
        <ConfirmDialog
          title={t('settings.about.resetTitle')}
          text={t('settings.about.resetConfirm')}
          confirmLabel={t('settings.about.reset')}
          onCancel={() => setConfirming(false)}
          onConfirm={resetAll}
        />
      )}
    </section>
  )
}
