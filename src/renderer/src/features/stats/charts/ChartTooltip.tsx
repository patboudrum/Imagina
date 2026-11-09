import type { ReactNode } from 'react'

interface Props {
  /** Position du repère dans le conteneur (px) ; le cadre reste dans les limites. */
  x: number
  y: number
  width: number
  title: string
  children: ReactNode
}

const TOOLTIP_WIDTH = 176

/** Info-bulle d'un graphique : la valeur d'abord, le libellé ensuite (texte seulement, jamais de HTML). */
export function ChartTooltip({ x, y, width, title, children }: Props): React.JSX.Element {
  const left = Math.min(Math.max(x + 12, 4), Math.max(4, width - TOOLTIP_WIDTH - 4))
  return (
    <div className="chart-tip" style={{ left, top: Math.max(0, y) }} data-testid="chart-tooltip">
      <div className="chart-tip__title">{title}</div>
      {children}
    </div>
  )
}

export function TipRow({
  label,
  value,
  strong = false
}: {
  label: string
  value: string
  strong?: boolean
}): React.JSX.Element {
  return (
    <div className={`chart-tip__row${strong ? ' chart-tip__row--strong' : ''}`}>
      <span className="chart-tip__value">{value}</span>
      <span className="chart-tip__label">{label}</span>
    </div>
  )
}
