import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Bucket, BucketPoint } from '@shared/stats-engine'
import { formatDay, formatDayShort, formatMonthYear, formatNumber } from '@renderer/lib/format'
import { bandIndex, barPath, formatTick, isCompactAxis, labelIndices, niceAxis } from '../scale'
import { ChartTooltip, TipRow } from './ChartTooltip'
import { bucketLabel } from '../labels'
import { useWidth } from './use-width'

interface Props {
  buckets: readonly BucketPoint[]
  bucket: Bucket
  /** Objectif quotidien : tracé seulement pour des barres au jour. */
  goal: number | null
  unit: string
}

const HEIGHT = 220
const MARGIN = { top: 14, right: 12, bottom: 26, left: 48 }
const MAX_BAR = 24
const BAR_GAP = 2

function bucketTitle(b: BucketPoint, bucket: Bucket): string {
  if (bucket === 'day') return formatDay(b.start)
  if (bucket === 'month') return formatMonthYear(b.start)
  return `${formatDayShort(b.start)} – ${formatDay(b.end)}`
}

/** Barres de l'écrit net par jour / semaine / mois ; un jour de coupes descend sous la base. */
export function BarsChart({ buckets, bucket, goal, unit }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)

  const nets = buckets.map((b) => b.net)
  const showGoal = bucket === 'day' && goal !== null
  const axis = niceAxis(Math.min(0, ...nets), Math.max(1, ...nets, showGoal ? goal : 0))
  const compact = isCompactAxis(axis)
  const plotW = Math.max(40, width - MARGIN.left - MARGIN.right)
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const y = (v: number): number => MARGIN.top + ((axis.max - v) / (axis.max - axis.min)) * plotH
  const band = plotW / Math.max(1, buckets.length)
  const barW = Math.max(1, Math.min(MAX_BAR, band - BAR_GAP))
  const base = y(0)

  const best = nets.length > 0 ? nets.indexOf(Math.max(...nets)) : -1
  const labels = labelIndices(buckets.length, Math.max(2, Math.floor(plotW / 70)))

  const select = (clientX: number, el: SVGSVGElement): void => {
    const rect = el.getBoundingClientRect()
    setActive(bandIndex(clientX - rect.left - MARGIN.left, 0, plotW, buckets.length))
  }
  const move = (delta: number): void =>
    setActive((i) =>
      Math.min(buckets.length - 1, Math.max(0, (i ?? (delta > 0 ? -1 : buckets.length)) + delta))
    )

  const shown = active !== null ? buckets[active] : undefined
  const activeX = active !== null ? MARGIN.left + band * (active + 0.5) : 0

  return (
    <div className="chart" ref={ref} data-testid="bars-chart">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        tabIndex={0}
        aria-label={t('stats.bars.aria', { count: buckets.length, unit })}
        onPointerMove={(e) => select(e.clientX, e.currentTarget)}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? buckets.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1)
          else if (e.key === 'ArrowLeft') move(-1)
          else if (e.key === 'Home') setActive(0)
          else if (e.key === 'End') setActive(buckets.length - 1)
          else if (e.key === 'Escape') setActive(null)
          else return
          e.preventDefault()
        }}
      >
        {axis.ticks.map((tick) => (
          <g key={tick}>
            <line
              className={tick === 0 ? 'chart__axis' : 'chart__grid'}
              x1={MARGIN.left}
              x2={MARGIN.left + plotW}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text
              className="chart__tick"
              x={MARGIN.left - 8}
              y={y(tick)}
              textAnchor="end"
              dy="0.32em"
            >
              {formatTick(tick, compact)}
            </text>
          </g>
        ))}

        {buckets.map((b, i) => {
          const x = MARGIN.left + band * i + (band - barW) / 2
          const d = barPath(x, barW, base, y(b.net), 4)
          return d === '' ? null : (
            <path
              key={b.start}
              d={d}
              className={`chart__bar${b.net < 0 ? ' chart__bar--neg' : ''}${i === active ? ' chart__bar--on' : ''}`}
            />
          )
        })}

        {showGoal && goal !== null && (
          <g>
            <line
              className="chart__goal"
              x1={MARGIN.left}
              x2={MARGIN.left + plotW}
              y1={y(goal)}
              y2={y(goal)}
            />
            <text className="chart__label" x={MARGIN.left + plotW} y={y(goal) - 4} textAnchor="end">
              {t('stats.bars.goalLine', { value: formatNumber(goal) })}
            </text>
          </g>
        )}

        {best >= 0 && (nets[best] ?? 0) > 0 && (
          <text
            className="chart__label"
            x={Math.min(
              Math.max(MARGIN.left + band * (best + 0.5), MARGIN.left + 18),
              MARGIN.left + plotW - 18
            )}
            y={y(nets[best] ?? 0) - 6}
            textAnchor="middle"
          >
            {formatNumber(nets[best] ?? 0)}
          </text>
        )}

        {labels.map((i) => (
          <text
            key={i}
            className="chart__tick"
            x={MARGIN.left + band * (i + 0.5)}
            y={HEIGHT - 8}
            textAnchor="middle"
          >
            {bucketLabel(buckets[i]!, bucket)}
          </text>
        ))}

        {active !== null && (
          <line
            className="chart__hair"
            x1={activeX}
            x2={activeX}
            y1={MARGIN.top}
            y2={MARGIN.top + plotH}
          />
        )}
      </svg>
      {shown && (
        <ChartTooltip x={activeX} y={MARGIN.top} width={width} title={bucketTitle(shown, bucket)}>
          <TipRow strong label={t('stats.tooltip.net')} value={formatNumber(shown.net)} />
          <TipRow label={t('stats.tooltip.added')} value={formatNumber(shown.added)} />
          <TipRow label={t('stats.tooltip.removed')} value={formatNumber(shown.removed)} />
          {bucket !== 'day' && (
            <TipRow label={t('stats.tooltip.days', { count: shown.days })} value="" />
          )}
        </ChartTooltip>
      )}
    </div>
  )
}
