import { useTranslation } from 'react-i18next'
import { PanelRight } from 'lucide-react'
import { useReferenceStore } from '@renderer/store/reference-store'

/** Bouton qui ouvre ou ferme le panneau de référence à côté de l'éditeur. */
export function ReferenceToggle(): React.JSX.Element {
  const { t } = useTranslation()
  const open = useReferenceStore((s) => s.open)
  const toggle = useReferenceStore((s) => s.toggle)
  return (
    <button
      type="button"
      className="btn btn--ghost"
      aria-pressed={open}
      title={t('research.reference.toggle')}
      data-testid="toggle-reference"
      onClick={toggle}
    >
      <PanelRight size={16} aria-hidden="true" /> {t('research.reference.title')}
    </button>
  )
}
