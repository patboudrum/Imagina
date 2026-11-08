import { useEffect, useId, useRef, useState } from 'react'
import { useAutosaved } from './use-autosaved'

interface Props {
  /** Change quand on passe à une autre fiche (réinitialise la saisie). */
  scope: string
  value: string
  label: string
  multiline?: boolean
  rows?: number
  maxLength: number
  suggestions?: readonly string[]
  placeholder?: string
  /** Focus à l'affichage, texte sélectionné (fiche qui vient d'être créée). */
  autoSelect?: boolean
  onAutoSelected?: () => void
  /** Champ obligatoire : vide à la sortie, il reprend la dernière valeur enregistrée. */
  required?: boolean
  /** Enregistre la valeur ; rejette en cas d'échec. Une valeur refusée par la fiche peut être ignorée. */
  onSave: (text: string) => Promise<void>
  testId?: string
}

/** Champ de fiche enregistré pendant la frappe. La saisie en cours prime sur la valeur enregistrée. */
export function AutosavedField({
  scope,
  value,
  label,
  multiline = false,
  rows = 3,
  maxLength,
  suggestions,
  placeholder,
  autoSelect = false,
  onAutoSelected,
  required = false,
  onSave,
  testId
}: Props): React.JSX.Element {
  const id = useId()
  const listId = `${id}-list`
  const [draft, setDraft] = useState(value)
  const dirty = useRef(false)
  const focused = useRef(false)
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const draftRef = useRef(value)
  const { schedule, flush } = useAutosaved<string>(scope, async (text) => {
    await onSave(text)
    if (draftRef.current === text) dirty.current = false
  })

  // Valeur venue d'ailleurs : reprise seulement si l'auteur n'est pas en train d'écrire ici.
  useEffect(() => {
    if (!dirty.current && !focused.current) {
      draftRef.current = value
      setDraft(value)
    }
  }, [value])

  useEffect(() => {
    if (!autoSelect) return
    inputRef.current?.focus()
    inputRef.current?.select()
    onAutoSelected?.()
  }, [autoSelect, onAutoSelected])

  const change = (text: string): void => {
    draftRef.current = text
    dirty.current = true
    setDraft(text)
    schedule(text)
  }

  const common = {
    id,
    ref: inputRef,
    value: draft,
    maxLength,
    placeholder,
    className: `field__input${multiline ? ' field__input--area' : ''}`,
    'data-testid': testId,
    onFocus: () => {
      focused.current = true
    },
    onBlur: () => {
      focused.current = false
      if (required && draftRef.current.trim() === '') {
        dirty.current = false
        draftRef.current = value
        setDraft(value)
        return
      }
      void flush()
    }
  }

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea {...common} rows={rows} onChange={(e) => change(e.target.value)} />
      ) : (
        <>
          <input
            {...common}
            list={suggestions && suggestions.length > 0 ? listId : undefined}
            onChange={(e) => change(e.target.value)}
          />
          {suggestions && suggestions.length > 0 && (
            <datalist id={listId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </>
      )}
    </div>
  )
}
