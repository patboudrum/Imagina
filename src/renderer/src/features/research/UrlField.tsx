import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink } from 'lucide-react'
import { hostOf, normalizeWebUrl, RESEARCH_LIMITS } from '@shared/research'
import { api } from '@renderer/lib/api'
import { registerFlush } from '@renderer/lib/flush-registry'
import { useResearchStore } from '@renderer/store/research-store'

/**
 * Adresse web d'un document. Contrairement aux autres champs, elle est enregistrée à la sortie
 * du champ ou à Entrée (une adresse à moitié tapée n'est pas une adresse), après vérification.
 */
export function UrlField({
  itemId,
  value,
  testId = 'research-url'
}: {
  itemId: number
  value: string
  testId?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const id = useId()
  const updateItem = useResearchStore((s) => s.updateItem)
  const [draft, setDraft] = useState(value)
  const [invalid, setInvalid] = useState(false)
  const draftRef = useRef(value)
  const valueRef = useRef(value)
  const focused = useRef(false)

  useEffect(() => {
    valueRef.current = value
    if (!focused.current) {
      draftRef.current = value
      setDraft(value)
    }
  }, [value])

  const commit = async (): Promise<void> => {
    const text = draftRef.current.trim()
    if (text === '') {
      setInvalid(false)
      if (valueRef.current !== '') await updateItem(itemId, { url: '' }).catch(() => undefined)
      return
    }
    const normalized = normalizeWebUrl(text)
    if (normalized === null) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    draftRef.current = normalized
    setDraft(normalized)
    if (normalized !== valueRef.current) {
      await updateItem(itemId, { url: normalized }).catch(() => undefined)
    }
  }

  // Fermeture du projet ou de la fenêtre avec une adresse saisie mais pas encore validée.
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })
  useEffect(() => registerFlush(() => commitRef.current()), [itemId])

  const host = hostOf(value)

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {t('research.fields.url')}
      </label>
      <div className="research-url">
        <input
          id={id}
          className="field__input"
          value={draft}
          maxLength={RESEARCH_LIMITS.url}
          placeholder={t('research.fields.urlPlaceholder')}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          data-testid={testId}
          onChange={(e) => {
            draftRef.current = e.target.value
            setDraft(e.target.value)
            if (invalid) setInvalid(false)
          }}
          onFocus={() => {
            focused.current = true
          }}
          onBlur={() => {
            focused.current = false
            void commit()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void commit()
          }}
        />
        <button
          type="button"
          className="btn"
          disabled={value === ''}
          data-testid="research-open-url"
          onClick={() => void api().research.openUrl(itemId)}
        >
          <ExternalLink size={14} aria-hidden="true" /> {t('research.url.open')}
        </button>
      </div>
      {invalid && (
        <p
          id={`${id}-error`}
          className="field__error"
          role="alert"
          data-testid="research-url-error"
        >
          {t('research.url.invalid')}
        </p>
      )}
      {!invalid && host !== '' && <p className="field__hint">{host}</p>}
    </div>
  )
}
