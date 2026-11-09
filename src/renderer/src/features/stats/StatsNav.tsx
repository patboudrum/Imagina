import { useTranslation } from 'react-i18next'
import { ChartColumn, ListTree, TextQuote } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { STATS_VIEWS, useStatsStore, type StatsView } from '@renderer/store/stats-store'

const ICONS: Record<StatsView, LucideIcon> = {
  writing: ChartColumn,
  plan: ListTree,
  text: TextQuote
}

/** Panneau de gauche des Statistiques : les trois vues. */
export function StatsNav(): React.JSX.Element {
  const { t } = useTranslation()
  const view = useStatsStore((s) => s.view)
  const setView = useStatsStore((s) => s.setView)
  return (
    <nav
      className="stats-nav"
      aria-label={t('sections.statistiques.navTitle')}
      data-testid="stats-nav"
    >
      {STATS_VIEWS.map((v) => {
        const Icon = ICONS[v]
        return (
          <button
            key={v}
            type="button"
            className={`stats-nav__item${view === v ? ' stats-nav__item--on' : ''}`}
            aria-current={view === v ? 'page' : undefined}
            onClick={() => setView(v)}
            data-testid={`stats-view-${v}`}
          >
            <Icon size={18} aria-hidden="true" />
            <span>
              <strong>{t(`stats.views.${v}`)}</strong>
              <small>{t(`stats.views.${v}Hint`)}</small>
            </span>
          </button>
        )
      })}
    </nav>
  )
}
