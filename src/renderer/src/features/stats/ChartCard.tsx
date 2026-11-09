import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
  title: string
  subtitle?: string
  /** Le graphique. */
  chart: ReactNode
  /** Son équivalent en tableau (chaque graphique en a un : aucune valeur ne dépend du survol). */
  table: ReactNode
  testId: string
}

/** Carte d'un graphique avec la bascule « Graphique | Tableau ». */
export function ChartCard({ title, subtitle, chart, table, testId }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const id = useId()
  const [mode, setMode] = useState<'graph' | 'table'>('graph')
  return (
    <section className="stat-card" aria-labelledby={id} data-testid={testId}>
      <header className="stat-card__head">
        <div>
          <h3 id={id} className="stat-card__title">
            {title}
          </h3>
          {subtitle && <p className="stat-card__sub">{subtitle}</p>}
        </div>
        <div className="seg" role="group" aria-label={t('stats.chart.show')}>
          {(['graph', 'table'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`seg__btn${mode === m ? ' seg__btn--on' : ''}`}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              data-testid={`${testId}-${m}`}
            >
              {t(`stats.chart.${m}`)}
            </button>
          ))}
        </div>
      </header>
      {mode === 'graph' ? chart : table}
    </section>
  )
}
