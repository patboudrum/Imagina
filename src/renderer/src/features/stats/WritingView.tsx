import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  buildHeatmap,
  bucketPoints,
  chooseBucket,
  computeStreaks,
  cumulative,
  fillDays,
  formatDuration,
  resolvePeriod,
  summarize,
  summarizeSessions
} from '@shared/stats-engine'
import type { StatsOverview } from '@shared/stats'
import { formatClock, formatDay, formatDayShort, formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { useStatsStore } from '@renderer/store/stats-store'
import { ChartCard } from './ChartCard'
import { BarsChart } from './charts/BarsChart'
import { CumulativeChart } from './charts/CumulativeChart'
import { HeatmapChart } from './charts/HeatmapChart'
import { BucketsTable, DailyTable, SessionsTable } from './DataTables'
import { GoalCard } from './GoalCard'
import { useUnit } from './use-unit'

function Kpi({
  label,
  value,
  sub,
  testId
}: {
  label: string
  value: string
  sub?: string
  testId: string
}): React.JSX.Element {
  return (
    <div className="kpi" data-testid={testId}>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value">{value}</span>
      {sub && <span className="kpi__sub">{sub}</span>}
    </div>
  )
}

export function WritingView({ overview }: { overview: StatsOverview }): React.JSX.Element {
  const { t } = useTranslation()
  const metric = useStatsStore((s) => s.metric)
  const period = useStatsStore((s) => s.period)
  const dailyGoal = useProjectStore((s) => s.dailyGoal)
  const unit = useUnit(metric)
  const { today, days, sessions } = overview

  const data = useMemo(() => {
    const range = resolvePeriod(period, today, days[0]?.day ?? null)
    const points = fillDays(days, range, metric)
    const bucket = chooseBucket(points.length)
    return {
      range,
      points,
      running: cumulative(points),
      summary: summarize(points),
      bucket,
      buckets: bucketPoints(points, bucket),
      streaks: computeStreaks(days, today, metric),
      heat: buildHeatmap(days, range, metric),
      sessions: summarizeSessions(sessions, range, metric)
    }
  }, [period, today, days, sessions, metric])

  const { points, running, summary, bucket, buckets, streaks, heat } = data
  const todayNet = points.find((p) => p.day === today)?.net ?? 0
  const hasWritten = days.length > 0
  const goalForToday = metric === 'words' ? dailyGoal : null
  const rounded = (v: number): string => formatNumber(Math.round(v))
  const sessionRows = data.sessions.rows.slice(0, 10)

  const barsTitle =
    bucket === 'day'
      ? t('stats.bars.title')
      : bucket === 'week'
        ? t('stats.bars.titleWeek')
        : t('stats.bars.titleMonth')
  const periodText = `${formatDayShort(data.range.from)} – ${formatDay(data.range.to)}`

  return (
    <div className="stats-view" data-testid="stats-writing">
      <GoalCard overview={overview} />

      {!hasWritten ? (
        <div className="empty-state" data-testid="stats-empty">
          <h2 className="empty-state__title">{t('stats.empty.title')}</h2>
          <p className="empty-state__text">{t('stats.empty.text')}</p>
        </div>
      ) : (
        <>
          <div className="kpis">
            <Kpi
              testId="kpi-today"
              label={t('stats.kpi.today')}
              value={formatNumber(todayNet)}
              sub={
                goalForToday
                  ? t('stats.kpi.todayOfGoal', { goal: formatNumber(goalForToday) })
                  : unit
              }
            />
            <Kpi
              testId="kpi-streak"
              label={t('stats.kpi.streak')}
              value={t('stats.kpi.streakDays', { count: streaks.current })}
              sub={
                streaks.current > 0 && !streaks.todayDone
                  ? t('stats.kpi.streakKeep')
                  : t('stats.kpi.streakRecord', { count: streaks.best })
              }
            />
            <Kpi
              testId="kpi-average"
              label={t('stats.kpi.average')}
              value={rounded(summary.averagePerDay)}
              sub={t('stats.kpi.averageSub', {
                week: rounded(summary.averagePerWeek),
                month: rounded(summary.averagePerMonth)
              })}
            />
            <Kpi
              testId="kpi-best"
              label={t('stats.kpi.best')}
              value={summary.bestDay ? formatNumber(summary.bestDay.net) : t('stats.kpi.bestNone')}
              sub={
                summary.bestDay
                  ? `${formatDayShort(summary.bestDay.day)} · ${t('stats.kpi.activeDays', { count: summary.activeDays, total: summary.days })}`
                  : undefined
              }
            />
          </div>

          <ChartCard
            testId="card-bars"
            title={barsTitle}
            subtitle={`${periodText} · ${unit}`}
            chart={<BarsChart buckets={buckets} bucket={bucket} goal={goalForToday} unit={unit} />}
            table={<BucketsTable buckets={buckets} bucket={bucket} />}
          />
          <ChartCard
            testId="card-cumulative"
            title={t('stats.cumulative.title')}
            subtitle={`${periodText} · ${unit}`}
            chart={<CumulativeChart points={points} running={running} unit={unit} />}
            table={<DailyTable points={points} running={running} />}
          />
          <ChartCard
            testId="card-heat"
            title={t('stats.heat.title')}
            subtitle={t('stats.heat.legend')}
            chart={<HeatmapChart heatmap={heat} unit={unit} />}
            table={<DailyTable points={points} running={running} onlyWritten />}
          />
          <ChartCard
            testId="card-sessions"
            title={t('stats.sessions.title')}
            subtitle={t('stats.sessions.hint')}
            chart={
              <div className="kpis kpis--inline" data-testid="sessions-summary">
                <Kpi
                  testId="kpi-sessions"
                  label={t('stats.sessions.title')}
                  value={formatNumber(data.sessions.count)}
                />
                <Kpi
                  testId="kpi-time"
                  label={t('stats.sessions.total')}
                  value={formatDuration(data.sessions.totalSeconds)}
                  sub={
                    data.sessions.count > 0
                      ? `${t('stats.sessions.average')} : ${formatDuration(data.sessions.averageSeconds)}`
                      : undefined
                  }
                />
                <Kpi
                  testId="kpi-speed"
                  label={t('stats.sessions.speed')}
                  value={
                    data.sessions.perHour === null
                      ? t('stats.sessions.speedNone')
                      : rounded(data.sessions.perHour)
                  }
                  sub={
                    data.sessions.perHour === null
                      ? undefined
                      : t('stats.sessions.speedUnit', { unit })
                  }
                />
                {sessionRows.length > 0 && (
                  <ul className="session-list" aria-label={t('stats.sessions.title')}>
                    {sessionRows.slice(0, 5).map((r) => (
                      <li key={r.id}>
                        <span>
                          {t('stats.sessions.row', {
                            day: formatDayShort(r.day),
                            clock: formatClock(r.startedAt)
                          })}
                        </span>
                        <span>{formatDuration(r.activeSeconds)}</span>
                        <span>{`${r.net >= 0 ? '+' : ''}${formatNumber(r.net)} ${unit}`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            }
            table={<SessionsTable rows={data.sessions.rows} unit={unit} />}
          />
        </>
      )}
    </div>
  )
}
