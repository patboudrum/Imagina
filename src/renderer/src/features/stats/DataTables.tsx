import { useTranslation } from 'react-i18next'
import type { BucketPoint, Bucket, DayPoint, SessionRow } from '@shared/stats-engine'
import { formatClock, formatDay, formatNumber } from '@renderer/lib/format'
import { formatDuration } from '@shared/stats-engine'
import { bucketLabel } from './labels'

/** Tableau d'une série groupée (équivalent des barres). */
export function BucketsTable({
  buckets,
  bucket
}: {
  buckets: readonly BucketPoint[]
  bucket: Bucket
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="stat-table-wrap">
      <table className="stat-table" data-testid="buckets-table">
        <thead>
          <tr>
            <th scope="col">{t('stats.table.period')}</th>
            <th scope="col" className="num">
              {t('stats.table.added')}
            </th>
            <th scope="col" className="num">
              {t('stats.table.removed')}
            </th>
            <th scope="col" className="num">
              {t('stats.table.net')}
            </th>
          </tr>
        </thead>
        <tbody>
          {[...buckets].reverse().map((b) => (
            <tr key={b.start}>
              <th scope="row">
                {bucket === 'day'
                  ? formatDay(b.start)
                  : `${bucketLabel(b, bucket)} – ${formatDay(b.end)}`}
              </th>
              <td className="num">{formatNumber(b.added)}</td>
              <td className="num">{formatNumber(b.removed)}</td>
              <td className="num">{formatNumber(b.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Tableau jour par jour avec le cumul (équivalent de la courbe ; `onlyWritten` pour le calendrier). */
export function DailyTable({
  points,
  running,
  onlyWritten = false
}: {
  points: readonly DayPoint[]
  running: readonly number[]
  onlyWritten?: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const rows = points
    .map((p, i) => ({ p, total: running[i] ?? 0 }))
    .filter(({ p }) => !onlyWritten || p.net !== 0)
    .reverse()
  return (
    <div className="stat-table-wrap">
      <table className="stat-table" data-testid="daily-table">
        <thead>
          <tr>
            <th scope="col">{t('stats.table.day')}</th>
            <th scope="col" className="num">
              {t('stats.table.added')}
            </th>
            <th scope="col" className="num">
              {t('stats.table.removed')}
            </th>
            <th scope="col" className="num">
              {t('stats.table.net')}
            </th>
            <th scope="col" className="num">
              {t('stats.table.cumulative')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ p, total }) => (
            <tr key={p.day}>
              <th scope="row">{formatDay(p.day)}</th>
              <td className="num">{formatNumber(p.added)}</td>
              <td className="num">{formatNumber(p.removed)}</td>
              <td className="num">{formatNumber(p.net)}</td>
              <td className="num">{formatNumber(total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="stat-empty">{t('stats.noData')}</p>}
    </div>
  )
}

export function SessionsTable({
  rows,
  unit
}: {
  rows: readonly SessionRow[]
  unit: string
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="stat-table-wrap">
      <table className="stat-table" data-testid="sessions-table">
        <thead>
          <tr>
            <th scope="col">{t('stats.table.started')}</th>
            <th scope="col" className="num">
              {t('stats.table.duration')}
            </th>
            <th scope="col" className="num">
              {unit.charAt(0).toUpperCase() + unit.slice(1)}
            </th>
            <th scope="col" className="num">
              {t('stats.table.perHour')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                {t('stats.sessions.row', {
                  day: formatDay(r.day),
                  clock: formatClock(r.startedAt)
                })}
              </th>
              <td className="num">{formatDuration(r.activeSeconds)}</td>
              <td className="num">{formatNumber(r.net)}</td>
              <td
                className="num"
                title={r.perHour === null ? t('stats.sessions.tooShort') : undefined}
              >
                {r.perHour === null ? '—' : formatNumber(Math.round(r.perHour))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="stat-empty">{t('stats.sessions.none')}</p>}
    </div>
  )
}
