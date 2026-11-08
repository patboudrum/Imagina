import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bookmark, Trash2 } from 'lucide-react'
import { useSearchStore } from '@renderer/store/search-store'

/** Recherches enregistrées : relancer, enregistrer la recherche actuelle, supprimer. */
export function SavedSearches(): React.JSX.Element {
  const { t } = useTranslation()
  const saved = useSearchStore((s) => s.saved)
  const text = useSearchStore((s) => s.query.text)
  const loadQuery = useSearchStore((s) => s.loadQuery)
  const saveCurrent = useSearchStore((s) => s.saveCurrent)
  const deleteSaved = useSearchStore((s) => s.deleteSaved)
  const [name, setName] = useState('')

  const submit = async (): Promise<void> => {
    const clean = name.trim()
    if (clean === '' || text.trim() === '') return
    if (await saveCurrent(clean)) setName('')
  }

  return (
    <div className="search-saved" data-testid="search-saved">
      {saved.length === 0 ? (
        <p className="search-hint">{t('search.saved.empty')}</p>
      ) : (
        <ul>
          {saved.map((s) => (
            <li key={s.id} className="search-saved__row">
              <button
                type="button"
                className="link-btn"
                data-testid="search-saved-run"
                onClick={() => loadQuery(s.query)}
              >
                <Bookmark size={12} aria-hidden="true" /> {s.name}
              </button>
              <small className="search-saved__text">{s.query.text}</small>
              <button
                type="button"
                className="search-icon-btn"
                aria-label={t('search.saved.delete', { name: s.name })}
                title={t('search.saved.delete', { name: s.name })}
                onClick={() => void deleteSaved(s.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="search-saved__form"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <input
          className="field__input"
          value={name}
          maxLength={80}
          placeholder={t('search.saved.namePlaceholder')}
          aria-label={t('search.saved.nameLabel')}
          data-testid="search-saved-name"
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          className="btn"
          disabled={name.trim() === '' || text.trim() === ''}
          data-testid="search-saved-save"
        >
          {t('search.saved.save')}
        </button>
      </form>
    </div>
  )
}
