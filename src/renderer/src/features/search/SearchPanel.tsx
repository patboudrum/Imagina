import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bookmark,
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  Regex,
  Replace,
  WholeWord,
  X
} from 'lucide-react'
import { SEARCH_SOURCES, type SearchSource } from '@shared/search'
import { useSearchStore } from '@renderer/store/search-store'
import { ReplaceBar } from './ReplaceBar'
import { SavedSearches } from './SavedSearches'
import { activeFilterCount } from './filter-count'
import { SearchFilters } from './SearchFilters'
import { SearchResultsList } from './SearchResultsList'
import { stepHit } from './search-actions'
import './search.css'

/** Panneau de recherche : s'affiche à droite sans bloquer l'éditeur (pas de fenêtre modale). */
export function SearchPanel(): React.JSX.Element | null {
  const open = useSearchStore((s) => s.open)
  return open ? <PanelBody /> : null
}

function PanelBody(): React.JSX.Element {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const query = useSearchStore((s) => s.query)
  const replaceMode = useSearchStore((s) => s.replaceMode)
  const filtersOpen = useSearchStore((s) => s.filtersOpen)
  const [savedOpen, setSavedOpen] = useState(false)
  const results = useSearchStore((s) => s.results)
  const loading = useSearchStore((s) => s.loading)
  const errorCode = useSearchStore((s) => s.errorCode)
  const saved = useSearchStore((s) => s.saved)
  const close = useSearchStore((s) => s.closePanel)
  const setText = useSearchStore((s) => s.setText)
  const setOptions = useSearchStore((s) => s.setOptions)
  const toggleSource = useSearchStore((s) => s.toggleSource)
  const setReplaceMode = useSearchStore((s) => s.setReplaceMode)
  const setFiltersOpen = useSearchStore((s) => s.setFiltersOpen)
  const clearError = useSearchStore((s) => s.clearError)

  // Le champ reçoit le focus à l'ouverture ; à la fermeture, on rend le focus à l'endroit d'origine.
  useEffect(() => {
    const previous = document.activeElement
    inputRef.current?.focus()
    inputRef.current?.select()
    return () => {
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus()
    }
  }, [])

  const filterCount = activeFilterCount(query.filters)
  const options = query.options
  const toggles = [
    { key: 'caseSensitive', icon: CaseSensitive, label: t('search.options.case') },
    { key: 'wholeWord', icon: WholeWord, label: t('search.options.word') },
    { key: 'regex', icon: Regex, label: t('search.options.regex') },
    { key: 'matchAccents', label: t('search.options.accents'), glyph: 'é' }
  ] as const

  let status: string
  if (errorCode) status = t(`errors.${errorCode}`)
  else if (query.text.trim() === '') status = t('search.status.idle')
  else if (query.sources.length === 0) status = t('search.status.noSource')
  else if (loading && !results) status = t('search.status.searching')
  else if (results && results.totalHits === 0) status = t('search.status.none')
  else if (results)
    status = t('search.status.found', {
      count: results.totalHits,
      items: t('search.status.itemCount', { count: results.groups.length })
    })
  else status = ''

  return (
    <aside
      className="search-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="search-panel-title"
      data-testid="search-panel"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close()
        }
      }}
    >
      <header className="search-panel__header">
        <h2 id="search-panel-title" className="panel-title">
          {t('search.title')}
        </h2>
        <button
          type="button"
          className="search-icon-btn"
          aria-label={t('common.close')}
          title={t('common.close')}
          onClick={close}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <div className="search-panel__body">
        <div className="search-query">
          <input
            ref={inputRef}
            className="field__input search-query__input"
            type="search"
            value={query.text}
            maxLength={500}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            data-testid="search-input"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void useSearchStore
                  .getState()
                  .runNow()
                  .then(() => stepHit(e.shiftKey ? -1 : 1))
              }
            }}
          />
          <div className="search-toggles" role="group" aria-label={t('search.options.title')}>
            {toggles.map((toggle) => {
              const Icon = 'icon' in toggle ? toggle.icon : null
              return (
                <button
                  key={toggle.key}
                  type="button"
                  className="search-toggle"
                  aria-pressed={options[toggle.key]}
                  title={toggle.label}
                  aria-label={toggle.label}
                  data-testid={`search-opt-${toggle.key}`}
                  onClick={() => setOptions({ [toggle.key]: !options[toggle.key] })}
                >
                  {Icon ? (
                    <Icon size={16} aria-hidden="true" />
                  ) : (
                    <span aria-hidden="true">{'glyph' in toggle ? toggle.glyph : ''}</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <fieldset className="search-sources">
          <legend className="visually-hidden">{t('search.sources.title')}</legend>
          {SEARCH_SOURCES.map((source: SearchSource) => (
            <label key={source} className="search-chip">
              <input
                type="checkbox"
                checked={query.sources.includes(source)}
                onChange={() => toggleSource(source)}
              />
              <span>{t(`search.sources.${source}`)}</span>
            </label>
          ))}
        </fieldset>

        <div className="search-panel__tabs">
          <button
            type="button"
            className="link-btn"
            aria-expanded={filtersOpen}
            data-testid="search-filters-toggle"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            {filtersOpen ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronRight size={14} aria-hidden="true" />
            )}{' '}
            {t('search.filters.title')}
            {filterCount > 0 && ` (${filterCount})`}
          </button>
          <button
            type="button"
            className="link-btn"
            aria-pressed={replaceMode}
            data-testid="search-replace-toggle"
            onClick={() => setReplaceMode(!replaceMode)}
          >
            <Replace size={14} aria-hidden="true" /> {t('search.replace.toggle')}
          </button>
          <button
            type="button"
            className="link-btn"
            aria-expanded={savedOpen}
            data-testid="search-saved-toggle"
            onClick={() => setSavedOpen(!savedOpen)}
          >
            <Bookmark size={14} aria-hidden="true" /> {t('search.saved.title')}
            {saved.length > 0 && ` (${saved.length})`}
          </button>
        </div>
        {savedOpen && <SavedSearches />}

        {filtersOpen && <SearchFilters />}
        {replaceMode && <ReplaceBar />}

        <p className="search-status" role="status" aria-live="polite" data-testid="search-status">
          {status}
          {errorCode && (
            <>
              {' '}
              <button type="button" className="link-btn" onClick={clearError}>
                {t('common.close')}
              </button>
            </>
          )}
        </p>
        {results?.truncated && <p className="search-hint">{t('search.status.truncated')}</p>}

        <SearchResultsList />
      </div>
    </aside>
  )
}
