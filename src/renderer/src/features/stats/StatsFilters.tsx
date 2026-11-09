import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { isDay, STATS_METRICS } from '@shared/stats'
import { PERIOD_KINDS, resolvePeriod, type PeriodKind } from '@shared/stats-engine'
import { AppError } from '@shared/errors'
import { useStatsStore } from '@renderer/store/stats-store'
import { exportCsv, type CsvKind } from './csv-actions'

const EXPORTS: readonly { kind: CsvKind; label: string; views: readonly string[] }[] = [
  { kind: 'daily', label: 'stats.filters.exportDaily', views: ['writing'] },
  { kind: 'sessions', label: 'stats.filters.exportSessions', views: ['writing'] },
  { kind: 'plan', label: 'stats.filters.exportPlan', views: ['plan'] }
]

/** Une seule ligne de filtres, au-dessus de tout ce qu'elle gouverne : période, unité, export. */
export function StatsFilters(): React.JSX.Element {
  const { t } = useTranslation()
  const view = useStatsStore((s) => s.view)
  const metric = useStatsStore((s) => s.metric)
  const period = useStatsStore((s) => s.period)
  const overview = useStatsStore((s) => s.overview)
  const setMetric = useStatsStore((s) => s.setMetric)
  const setPeriod = useStatsStore((s) => s.setPeriod)
  const [menuOpen, setMenuOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const today = overview?.today ?? ''
  const range = overview ? resolvePeriod(period, today, overview.days[0]?.day ?? null) : null
  const customInvalid =
    period.kind === 'custom' &&
    !(
      isDay(period.from) &&
      isDay(period.to) &&
      period.from <= period.to &&
      range?.from === period.from
    )

  // Ferme le menu d'export au clic ailleurs ou à Échap.
  useEffect(() => {
    if (!menuOpen) return
    const close = (e: Event): void => {
      if (
        e instanceof KeyboardEvent
          ? e.key === 'Escape'
          : !menuRef.current?.contains(e.target as Node)
      ) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [menuOpen])

  useEffect(() => {
    if (notice === null) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const choosePeriod = (kind: PeriodKind): void => {
    if (kind === 'custom') {
      const from = period.kind === 'custom' && period.from ? period.from : (range?.from ?? today)
      const to = period.kind === 'custom' && period.to ? period.to : (range?.to ?? today)
      setPeriod({ kind: 'custom', from, to })
    } else setPeriod({ kind })
  }

  const run = async (kind: CsvKind): Promise<void> => {
    setMenuOpen(false)
    try {
      const path = await exportCsv(kind, t)
      if (path) setNotice(t('stats.csv.exported'))
    } catch (error) {
      setNotice(t(`errors.${error instanceof AppError ? error.code : 'unknown'}`))
    }
  }

  const showPeriod = view === 'writing'
  const exports = EXPORTS.filter((e) => e.views.includes(view))

  return (
    <div
      className="stats-filters"
      role="group"
      aria-label={t('stats.filters.label')}
      data-testid="stats-filters"
    >
      {showPeriod && (
        <div className="stats-filters__group">
          <span className="stats-filters__label" id="stats-period-label">
            {t('stats.filters.period')}
          </span>
          <div className="seg" role="group" aria-labelledby="stats-period-label">
            {PERIOD_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`seg__btn${period.kind === kind ? ' seg__btn--on' : ''}`}
                aria-pressed={period.kind === kind}
                onClick={() => choosePeriod(kind)}
                data-testid={`period-${kind}`}
              >
                {t(`stats.filters.p${kind}`)}
              </button>
            ))}
          </div>
          {period.kind === 'custom' && (
            <span className="stats-filters__dates">
              <label>
                <span className="sr-only">{t('stats.filters.from')}</span>
                <input
                  type="date"
                  className="goal__input"
                  value={period.from ?? ''}
                  max={today}
                  aria-invalid={customInvalid}
                  onChange={(e) =>
                    setPeriod({ kind: 'custom', from: e.target.value, to: period.to ?? today })
                  }
                  data-testid="period-from"
                />
              </label>
              <span aria-hidden="true">→</span>
              <label>
                <span className="sr-only">{t('stats.filters.to')}</span>
                <input
                  type="date"
                  className="goal__input"
                  value={period.to ?? ''}
                  max={today}
                  aria-invalid={customInvalid}
                  onChange={(e) =>
                    setPeriod({ kind: 'custom', from: period.from ?? today, to: e.target.value })
                  }
                  data-testid="period-to"
                />
              </label>
            </span>
          )}
        </div>
      )}

      {view !== 'text' && (
        <div className="stats-filters__group">
          <span className="stats-filters__label" id="stats-unit-label">
            {t('stats.filters.unit')}
          </span>
          <div className="seg" role="group" aria-labelledby="stats-unit-label">
            {STATS_METRICS.map((m) => (
              <button
                key={m}
                type="button"
                className={`seg__btn${metric === m ? ' seg__btn--on' : ''}`}
                aria-pressed={metric === m}
                onClick={() => setMetric(m)}
                data-testid={`metric-${m}`}
              >
                {t(`stats.filters.${m}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="stats-filters__end">
        {notice && (
          <p className="stat-note" role="status">
            {notice}
          </p>
        )}
        {exports.length > 0 && (
          <div className="stats-filters__export" ref={menuRef}>
            <button
              type="button"
              className="btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              data-testid="export-menu"
            >
              <Download size={16} aria-hidden="true" />
              {t('stats.filters.export')}
            </button>
            {menuOpen && (
              <div className="stats-menu" role="menu">
                {exports.map((e) => (
                  <button
                    key={e.kind}
                    type="button"
                    role="menuitem"
                    className="stats-menu__item"
                    onClick={() => void run(e.kind)}
                    data-testid={`export-${e.kind}`}
                  >
                    {t(e.label)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {customInvalid && (
        <p className="stat-note stats-filters__warn" role="alert">
          {t('stats.filters.invalidPeriod')}
        </p>
      )}
    </div>
  )
}
