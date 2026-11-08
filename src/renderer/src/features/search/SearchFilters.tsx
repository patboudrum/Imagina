import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { hasPlanFilter } from '@shared/search'
import { buildOutline } from '@renderer/lib/outline'
import { useProjectStore } from '@renderer/store/project-store'
import { useSearchStore } from '@renderer/store/search-store'
import { activeFilterCount } from './filter-count'
import { useWorldStore } from '@renderer/store/world-store'

function toggled(list: readonly number[], id: number): number[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

/** Filtres de la recherche : statut, étiquette, point de vue, lieu, fiche, dates, portion, exclusions. */
export function SearchFilters(): React.JSX.Element {
  const { t } = useTranslation()
  const filters = useSearchStore((s) => s.query.filters)
  const setFilters = useSearchStore((s) => s.setFilters)
  const statuses = useProjectStore((s) => s.statuses)
  const tags = useProjectStore((s) => s.tags)
  const nodes = useProjectStore((s) => s.nodes)
  const entities = useWorldStore((s) => s.entities)

  const outline = useMemo(() => buildOutline(nodes), [nodes])
  const titleOf = (id: number): string =>
    nodes.find((n) => n.id === id)?.title || t('outline.untitled')
  const activeEntities = entities.filter((e) => !e.trashed)

  return (
    <div className="search-filters" data-testid="search-filters">
      {statuses.length > 0 && (
        <fieldset className="search-filters__group">
          <legend>{t('search.filters.status')}</legend>
          <div className="search-chips">
            {statuses.map((s) => (
              <label key={s.id} className="search-chip">
                <input
                  type="checkbox"
                  checked={filters.statusIds.includes(s.id)}
                  onChange={() => setFilters({ statusIds: toggled(filters.statusIds, s.id) })}
                />
                <span>{s.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {tags.length > 0 && (
        <fieldset className="search-filters__group">
          <legend>{t('search.filters.tags')}</legend>
          <div className="search-chips">
            {tags.map((tag) => (
              <label key={tag.id} className="search-chip">
                <input
                  type="checkbox"
                  checked={filters.tagIds.includes(tag.id)}
                  onChange={() => setFilters({ tagIds: toggled(filters.tagIds, tag.id) })}
                />
                <span>{tag.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="search-filters__row">
        <label className="field">
          <span className="field__label">{t('search.filters.pov')}</span>
          <input
            className="field__input"
            value={filters.pov}
            maxLength={200}
            placeholder={t('search.filters.contains')}
            onChange={(e) => setFilters({ pov: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="field__label">{t('search.filters.location')}</span>
          <input
            className="field__input"
            value={filters.location}
            maxLength={200}
            placeholder={t('search.filters.contains')}
            onChange={(e) => setFilters({ location: e.target.value })}
          />
        </label>
      </div>

      <div className="search-filters__row">
        <label className="field">
          <span className="field__label">{t('search.filters.modifiedFrom')}</span>
          <input
            type="date"
            className="field__input"
            value={filters.modifiedFrom ?? ''}
            onChange={(e) => setFilters({ modifiedFrom: e.target.value || null })}
          />
        </label>
        <label className="field">
          <span className="field__label">{t('search.filters.modifiedTo')}</span>
          <input
            type="date"
            className="field__input"
            value={filters.modifiedTo ?? ''}
            onChange={(e) => setFilters({ modifiedTo: e.target.value || null })}
          />
        </label>
      </div>

      <label className="field">
        <span className="field__label">{t('search.filters.under')}</span>
        <select
          className="field__input"
          data-testid="search-filter-under"
          value={filters.underNodeId ?? ''}
          onChange={(e) =>
            setFilters({ underNodeId: e.target.value === '' ? null : Number(e.target.value) })
          }
        >
          <option value="">{t('search.filters.wholeProject')}</option>
          {outline.map(({ node, depth }) => (
            <option key={node.id} value={node.id}>
              {`${' '.repeat(depth)}${node.title || t('outline.untitled')}`}
            </option>
          ))}
        </select>
      </label>

      {activeEntities.length > 0 && (
        <label className="field">
          <span className="field__label">{t('search.filters.entity')}</span>
          <select
            className="field__input"
            value=""
            onChange={(e) => {
              const id = Number(e.target.value)
              if (id > 0) setFilters({ entityIds: toggled(filters.entityIds, id) })
            }}
          >
            <option value="">{t('search.filters.addEntity')}</option>
            {activeEntities
              .filter((e) => !filters.entityIds.includes(e.id))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {filters.entityIds.length > 0 && (
        <ul className="search-chips" aria-label={t('search.filters.entity')}>
          {filters.entityIds.map((id) => (
            <li key={id} className="search-chip search-chip--removable">
              <span>{entities.find((e) => e.id === id)?.name ?? '?'}</span>
              <button
                type="button"
                aria-label={t('search.filters.remove')}
                onClick={() => setFilters({ entityIds: toggled(filters.entityIds, id) })}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {filters.excludedNodeIds.length > 0 && (
        <div className="search-filters__group">
          <span className="field__label">{t('search.filters.excluded')}</span>
          <ul className="search-chips">
            {filters.excludedNodeIds.map((id) => (
              <li key={id} className="search-chip search-chip--removable">
                <span>{titleOf(id)}</span>
                <button
                  type="button"
                  aria-label={t('search.filters.include', { title: titleOf(id) })}
                  onClick={() =>
                    setFilters({ excludedNodeIds: toggled(filters.excludedNodeIds, id) })
                  }
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasPlanFilter(filters) && <p className="search-hint">{t('search.filters.planHint')}</p>}
      {activeFilterCount(filters) > 0 && (
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() =>
            setFilters({
              statusIds: [],
              tagIds: [],
              pov: '',
              location: '',
              entityIds: [],
              modifiedFrom: null,
              modifiedTo: null,
              underNodeId: null,
              excludedNodeIds: []
            })
          }
        >
          {t('search.filters.clear')}
        </button>
      )}
    </div>
  )
}
