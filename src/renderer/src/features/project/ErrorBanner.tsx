import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { useProjectStore } from '@renderer/store/project-store'
import './project.css'

/** Message d'erreur compréhensible (en français), fermable, annoncé aux lecteurs d'écran. */
export function ErrorBanner(): React.JSX.Element | null {
  const { t } = useTranslation()
  const code = useProjectStore((s) => s.errorCode)
  const clear = useProjectStore((s) => s.clearError)
  if (!code) return null
  return (
    <div className="banner banner--error" role="alert" data-testid="error-banner">
      <span>{t(`errors.${code}`)}</span>
      <button
        type="button"
        className="banner__close"
        onClick={clear}
        aria-label={t('common.close')}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
