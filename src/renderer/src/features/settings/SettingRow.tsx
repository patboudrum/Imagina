import type { ReactNode } from 'react'

interface Props {
  /** Identifiant du contrôle (pour l'étiquette). */
  htmlFor?: string
  label: string
  hint?: string
  children: ReactNode
}

/** Une ligne de réglage : étiquette et aide à gauche, contrôle à droite. */
export function SettingRow({ htmlFor, label, hint, children }: Props): React.JSX.Element {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        {/* Sans contrôle unique à désigner (groupe de boutons), un simple texte : un `for` vers un
            identifiant inexistant ne ferait que tromper les lecteurs d'écran. */}
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {hint && <small>{hint}</small>}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  )
}

/** Case à cocher présentée comme une ligne de réglage. */
export function ToggleRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
  testId
}: {
  id: string
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  testId?: string
}): React.JSX.Element {
  return (
    <SettingRow htmlFor={id} label={label} {...(hint ? { hint } : {})}>
      <input
        id={id}
        type="checkbox"
        className="settings-check"
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
      />
    </SettingRow>
  )
}
