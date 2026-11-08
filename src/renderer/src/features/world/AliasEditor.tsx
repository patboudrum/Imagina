import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { WORLD_LIMITS, cleanName } from '@shared/world'

interface Props {
  aliases: readonly string[]
  name: string
  onChange: (aliases: string[]) => void
}

/** Surnoms et autres façons de désigner la fiche (cherchés dans le texte, proposés par « @ »). */
export function AliasEditor({ aliases, name, onChange }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const id = useId()
  const [draft, setDraft] = useState('')

  const add = (): void => {
    const alias = cleanName(draft)
    if (alias === '' || alias === name || aliases.includes(alias)) {
      setDraft('')
      return
    }
    if (aliases.length >= WORLD_LIMITS.maxAliases) return
    onChange([...aliases, alias])
    setDraft('')
  }

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {t('world.aliases.label')}
      </label>
      {aliases.length > 0 && (
        <ul className="chips" aria-label={t('world.aliases.list')}>
          {aliases.map((alias) => (
            <li key={alias} className="chip chip--on">
              {alias}
              <button
                type="button"
                className="chip__remove"
                aria-label={t('world.aliases.remove', { alias })}
                onClick={() => onChange(aliases.filter((a) => a !== alias))}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        className="field__input"
        value={draft}
        maxLength={WORLD_LIMITS.alias}
        placeholder={t('world.aliases.placeholder')}
        data-testid="alias-input"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            add()
          }
        }}
      />
    </div>
  )
}
