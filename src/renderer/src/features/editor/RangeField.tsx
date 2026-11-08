/** Curseur à glissière avec sa valeur affichée (panneaux de réglages). */
interface RangeProps {
  id: string
  label: string
  value: number
  display: string
  limits: { min: number; max: number; step: number }
  onChange: (value: number) => void
}

export function RangeField({
  id,
  label,
  value,
  display,
  limits,
  onChange
}: RangeProps): React.JSX.Element {
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={id}>{display}</output>
    </div>
  )
}
