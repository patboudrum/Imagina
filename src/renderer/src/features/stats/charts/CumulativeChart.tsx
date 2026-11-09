import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DayPoint } from '@shared/stats-engine'
import { formatDay, formatDayShort, formatNumber } from '@renderer/lib/format'
import { formatTick, isCompactAxis, labelIndices, nearestIndex, niceAxis } from '../scale'
import { ChartTooltip, TipRow } from './ChartTooltip'
import { useWidth } from './use-width'

interface Props {
  points: readonly DayPoint[]
  /** Somme courante de l'écrit net, un nombre par point. */
  running: readonly number[]
  unit: string
}

const HEIGHT = 220
const MARGIN = { top: 14, right: 16, bottom: 26, left: 48 }

/** Courbe cumulative de l'écrit net sur la période ; un repère suit le pointeur. */
export function CumulativeChart({ points, running, unit }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)

  const axis = niceAxis(Math.min(0, ...running), Math.max(1, ...running))
  const compact = isCompactAxis(axis)
  const plotW = Math.max(40, width - MARGIN.left - MARGIN.right)
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const n = points.length
  const x = (i: number): number => MARGIN.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const y = (v: number): number => MARGIN.top + ((axis.max - v) / (axis.max - axis.min)) * plotH
  const labels = labelIndices(n, Math.max(2, Math.floor(plotW / 80)))

  const line = running
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join(' ')
  const area = n > 0 ? `${line} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : ''

  const select = (clientX: number, el: SVGSVGElement): void => {
    const rect = el.getBoundingClientRect()
    setActive(nearestIndex(clientX - rect.left, MARGIN.left, MARGIN.left + plotW, n))
  }
  const move = (delta: number): void =>
    setActive((i) => Math.min(n - 1, Math.max(0, (i ?? (delta > 0 ? -1 : n)) + delta)))

  const lastIndex = n - 1
  const point = active !== null ? points[active] : undefined

  return (
    <div className="chart" ref={ref} data-testid="cumulative-chart">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        tabIndex={0}
        aria-label={t('stats.cumulative.aria', {
          total: formatNumber(running[lastIndex] ?? 0),
          unit
        })}
        onPointerMove={(e) => select(e.clientX, e.currentTarget)}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? lastIndex)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1)
          else if (e.key === 'ArrowLeft') move(-1)
          else if (e.key === 'Home') setActive(0)
          else if (e.key === 'End') setActive(lastIndex)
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

        {n > 0 && <path d={area} className="chart__area" />}
        {n > 0 && <path d={line} className="chart__line" />}

        {labels.map((i) => (
          <text key={i} className="chart__tick" x={x(i)} y={HEIGHT - 8} textAnchor="middle">
            {formatDayShort(points[i]!.day)}
          </text>
        ))}

        {n > 0 && active === null && (
          <g>
            <circle
              className="chart__dot-ring"
              cx={x(lastIndex)}
              cy={y(running[lastIndex] ?? 0)}
              r={6}
            />
            <circle
              className="chart__dot"
              cx={x(lastIndex)}
              cy={y(running[lastIndex] ?? 0)}
              r={4}
            />
            <text
              className="chart__label"
              x={Math.min(x(lastIndex), MARGIN.left + plotW - 4)}
              y={y(running[lastIndex] ?? 0) - 10}
              textAnchor="end"
            >
              {formatNumber(running[lastIndex] ?? 0)}
            </text>
          </g>
        )}

        {active !== null && point && (
          <g>
            <line
              className="chart__hair"
              x1={x(active)}
              x2={x(active)}
              y1={MARGIN.top}
              y2={MARGIN.top + plotH}
            />
            <circle className="chart__dot-ring" cx={x(active)} cy={y(running[active] ?? 0)} r={6} />
            <circle className="chart__dot" cx={x(active)} cy={y(running[active] ?? 0)} r={4} />
          </g>
        )}
      </svg>
      {active !== null && point && (
        <ChartTooltip x={x(active)} y={MARGIN.top} width={width} title={formatDay(point.day)}>
          <TipRow
            strong
            label={t('stats.tooltip.cumulative')}
            value={formatNumber(running[active] ?? 0)}
          />
          <TipRow label={t('stats.tooltip.net')} value={formatNumber(point.net)} />
        </ChartTooltip>
      )}
    </div>
  )
}
