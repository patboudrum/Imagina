import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Heatmap } from '@shared/stats-engine'
import { formatDay, formatNumber } from '@renderer/lib/format'
import { ChartTooltip, TipRow } from './ChartTooltip'
import { useWidth } from './use-width'

interface Props {
  heatmap: Heatmap
  unit: string
}

const GAP = 3
const LEFT = 30
const TOP = 18
const WEEKDAYS = [0, 2, 4] // lundi, mercredi, vendredi

const LEVELS = [0, 1, 2, 3, 4] as const

/** Calendrier de chaleur : une colonne par semaine (lundi → dimanche), cinq niveaux d'une seule teinte. */
export function HeatmapChart({ heatmap, unit }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<{ w: number; d: number } | null>(null)

  const weeks = heatmap.weeks
  const cell = Math.max(
    8,
    Math.min(16, Math.floor((width - LEFT - 4) / Math.max(1, weeks.length)) - GAP)
  )
  const step = cell + GAP
  const height = TOP + 7 * step
  const weekdayNames = (i: number): string =>
    new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(new Date(2026, 10, 9 + i))

  // Mois : une étiquette au-dessus de la première semaine qui contient un 1er jour (ou la première colonne).
  const months: { w: number; label: string }[] = []
  weeks.forEach((week, w) => {
    const first = week.find((c) => c.day.endsWith('-01'))
    if (first)
      months.push({
        w,
        label: new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(
          new Date(Number(first.day.slice(0, 4)), Number(first.day.slice(5, 7)) - 1, 1)
        )
      })
  })

  const cellAt = active ? weeks[active.w]?.[active.d] : undefined
  const move = (dw: number, dd: number): void =>
    setActive((a) => {
      const from = a ?? { w: weeks.length - 1, d: 0 }
      const w = Math.min(weeks.length - 1, Math.max(0, from.w + dw))
      const d = Math.min(6, Math.max(0, from.d + dd))
      return weeks[w]?.[d]?.future ? from : { w, d }
    })

  return (
    <div className="chart" ref={ref} data-testid="heatmap-chart">
      <svg
        width={Math.min(width, LEFT + weeks.length * step + 4)}
        height={height}
        role="img"
        tabIndex={0}
        aria-label={t('stats.heat.aria', { unit })}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((a) => a ?? { w: weeks.length - 1, d: 0 })}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1, 0)
          else if (e.key === 'ArrowLeft') move(-1, 0)
          else if (e.key === 'ArrowDown') move(0, 1)
          else if (e.key === 'ArrowUp') move(0, -1)
          else if (e.key === 'Escape') setActive(null)
          else return
          e.preventDefault()
        }}
      >
        {months.map((m) => (
          <text key={m.w} className="chart__tick" x={LEFT + m.w * step} y={11}>
            {m.label}
          </text>
        ))}
        {WEEKDAYS.map((d) => (
          <text key={d} className="chart__tick" x={0} y={TOP + d * step + cell / 2} dy="0.32em">
            {weekdayNames(d)}
          </text>
        ))}
        {weeks.map((week, w) =>
          week.map((c, d) =>
            c.future ? null : (
              <rect
                key={c.day}
                className={`heat heat--${c.level}${c.inPeriod ? '' : ' heat--out'}${active?.w === w && active.d === d ? ' heat--on' : ''}`}
                x={LEFT + w * step}
                y={TOP + d * step}
                width={cell}
                height={cell}
                rx={2}
                onPointerEnter={() => setActive({ w, d })}
              />
            )
          )
        )}
      </svg>

      <div className="heat-legend" aria-hidden="true">
        <span>{t('stats.heat.less')}</span>
        {LEVELS.map((l) => (
          <span key={l} className={`heat-legend__cell heat heat--${l}`} />
        ))}
        <span>{t('stats.heat.more')}</span>
      </div>

      {cellAt && active && (
        <ChartTooltip
          x={LEFT + active.w * step}
          y={TOP + active.d * step - 6}
          width={width}
          title={formatDay(cellAt.day)}
        >
          <TipRow
            strong
            label={cellAt.inPeriod ? unit : t('stats.heat.outside')}
            value={cellAt.value > 0 ? formatNumber(cellAt.value) : t('stats.heat.none')}
          />
        </ChartTooltip>
      )}
    </div>
  )
}
