import { useTranslation } from 'react-i18next'
import { BookText, FileText, LayoutGrid, Table2 } from 'lucide-react'
import { CARTABLE_VIEWS, useCartableStore, type CartableView } from '@renderer/store/cartable-store'

const ICONS: Record<CartableView, typeof FileText> = {
  write: FileText,
  cards: LayoutGrid,
  outline: Table2,
  manuscript: BookText
}

/** Choix du mode d'affichage du Cartable (écrire, cartes, plan, manuscrit continu). */
export function ViewSwitcher(): React.JSX.Element {
  const { t } = useTranslation()
  const view = useCartableStore((s) => s.view)
  const setView = useCartableStore((s) => s.setView)

  return (
    <div className="view-switcher" role="group" aria-label={t('views.label')}>
      {CARTABLE_VIEWS.map((id) => {
        const Icon = ICONS[id]
        return (
          <button
            key={id}
            type="button"
            className={`view-switcher__btn${view === id ? ' view-switcher__btn--active' : ''}`}
            aria-pressed={view === id}
            title={t(`views.${id}Hint`)}
            data-testid={`view-${id}`}
            onClick={() => setView(id)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{t(`views.${id}`)}</span>
          </button>
        )
      })}
    </div>
  )
}
