import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useStatsStore } from '@renderer/store/stats-store'
import { PlanView } from './PlanView'
import { StatsFilters } from './StatsFilters'
import { TextView } from './TextView'
import { WritingView } from './WritingView'
import './stats.css'

/** Zone centrale des Statistiques : filtres, puis la vue choisie. Relit les données à l'entrée. */
export function StatsStage(): React.JSX.Element {
  const { t } = useTranslation()
  const view = useStatsStore((s) => s.view)
  const overview = useStatsStore((s) => s.overview)
  const loading = useStatsStore((s) => s.loading)
  const errorCode = useStatsStore((s) => s.errorCode)
  const load = useStatsStore((s) => s.load)

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="stats-stage" data-testid="stats-stage">
      <StatsFilters />
      {errorCode && (
        <p className="stat-note stat-note--error" role="alert" data-testid="stats-error">
          {t(`errors.${errorCode}`)}
        </p>
      )}
      <div className={`stats-body${loading && overview ? ' is-loading' : ''}`} aria-busy={loading}>
        {view === 'writing' ? (
          overview ? (
            <WritingView overview={overview} />
          ) : (
            <p className="stat-empty">{t('stats.loading')}</p>
          )
        ) : view === 'plan' ? (
          <PlanView />
        ) : (
          <TextView />
        )}
      </div>
    </div>
  )
}
