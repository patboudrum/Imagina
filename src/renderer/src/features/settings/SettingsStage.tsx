import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettingsStore } from '@renderer/store/settings-store'
import { AboutPage } from './AboutPage'
import { AiPage } from './AiPage'
import { AppearancePage } from './AppearancePage'
import { BackupsPage } from './BackupsPage'
import { CorrectionPage } from './CorrectionPage'
import { EditorPage } from './EditorPage'
import { FocusPage } from './FocusPage'
import { ShortcutsPage } from './ShortcutsPage'
import './settings.css'

/** Zone centrale des Paramètres : la page de la catégorie choisie. */
export function SettingsStage(): React.JSX.Element {
  const { t } = useTranslation()
  const category = useSettingsStore((s) => s.category)
  const errorCode = useSettingsStore((s) => s.errorCode)
  const load = useSettingsStore((s) => s.load)

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="settings-stage" data-testid="settings-stage">
      <div className="settings-body">
        {errorCode && (
          <p className="settings-result settings-result--bad" role="alert">
            {t(`errors.${errorCode}`, { defaultValue: t('errors.unknown') })}
          </p>
        )}
        {category === 'appearance' && <AppearancePage />}
        {category === 'editor' && <EditorPage />}
        {category === 'focus' && <FocusPage />}
        {category === 'correction' && <CorrectionPage />}
        {category === 'ai' && <AiPage />}
        {category === 'backups' && <BackupsPage />}
        {category === 'shortcuts' && <ShortcutsPage />}
        {category === 'about' && <AboutPage />}
      </div>
    </div>
  )
}
