import { useEffect, useId, useRef, useState } from 'react'
import { Autosaver } from '@renderer/lib/autosave'
import { registerFlush } from '@renderer/lib/flush-registry'
import { useProjectStore } from '@renderer/store/project-store'

export type MetaFieldName = 'synopsis' | 'notes' | 'pov' | 'location' | 'storyDate'

interface Props {
  nodeId: number
  field: MetaFieldName
  /** Valeur enregistrée (la saisie en cours prime tant qu'elle n'est pas enregistrée). */
  value: string
  label: string
  multiline?: boolean
  rows?: number
  maxLength: number
  /** Suggestions (valeurs déjà utilisées dans le projet). */
  suggestions?: string[]
  /** Étiquette visuellement masquée (cartes) au lieu d'un libellé affiché. */
  hideLabel?: boolean
  className?: string
  testId?: string
}

/**
 * Champ de fiche enregistré automatiquement (même mécanique que le texte : délai, réessai,
 * enregistrement forcé au changement d'élément, à la fermeture du projet et de la fenêtre).
 */
export function MetaField({
  nodeId,
  field,
  value,
  label,
  multiline = false,
  rows = 3,
  maxLength,
  suggestions,
  hideLabel = false,
  className,
  testId
}: Props): React.JSX.Element {
  const id = useId()
  const listId = `${id}-list`
  const [draft, setDraft] = useState(value)
  const draftRef = useRef(value)
  const dirty = useRef(false)
  const focused = useRef(false)
  const saver = useRef<Autosaver | null>(null)

  // Une modification venue d'ailleurs (fusion, autre vue) est reprise si on n'est pas en train d'écrire.
  useEffect(() => {
    if (!dirty.current && !focused.current) {
      draftRef.current = value
      setDraft(value)
    }
  }, [value])

  useEffect(() => {
    const autosaver = new Autosaver({
      delayMs: 700,
      maxWaitMs: 4000,
      save: async (text) => {
        await useProjectStore.getState().updateNodeMeta(nodeId, { [field]: text })
        if (draftRef.current === text) dirty.current = false
      }
    })
    saver.current = autosaver
    const unregister = registerFlush(() => autosaver.flush())
    return () => {
      unregister()
      void autosaver.flush().finally(() => autosaver.dispose())
      saver.current = null
    }
  }, [nodeId, field])

  const onChange = (text: string): void => {
    draftRef.current = text
    dirty.current = true
    setDraft(text)
    saver.current?.schedule(text)
  }

  const common = {
    id,
    value: draft,
    maxLength,
    className: `field__input${multiline ? ' field__input--area' : ''}${className ? ` ${className}` : ''}`,
    'aria-label': hideLabel ? label : undefined,
    'data-testid': testId,
    onFocus: () => {
      focused.current = true
    },
    onBlur: () => {
      focused.current = false
      void saver.current?.flush()
    }
  }

  return (
    <div className="field">
      {!hideLabel && (
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
      )}
      {multiline ? (
        <textarea {...common} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <>
          <input
            {...common}
            list={suggestions && suggestions.length > 0 ? listId : undefined}
            onChange={(e) => onChange(e.target.value)}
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
