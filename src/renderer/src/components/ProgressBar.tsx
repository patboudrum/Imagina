interface Props {
  ratio: number
  label: string
  reached?: boolean
}

/** Barre de progression discrète (accessible : role="progressbar"). */
export function ProgressBar({ ratio, label, reached = false }: Props): React.JSX.Element {
  const percent = Math.round(ratio * 100)
  return (
    <div
      className={`progress${reached ? ' progress--reached' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div className="progress__fill" style={{ width: `${percent}%` }} />
    </div>
  )
}
