import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { FilterX } from 'lucide-react'
import type { NodeKind } from '@shared/project'
import {
  distinctValues,
  GROUP_BY_OPTIONS,
  isFilterActive,
  isGroupBy
} from '@renderer/lib/node-filter'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'

interface Props {
  /** Affiche le choix du regroupement (vue « Plan » uniquement). */
  withGrouping?: boolean
}

const KINDS: NodeKind[] = ['part', 'chapter', 'scene']

/** Filtres communs aux cartes et au tableau du plan. */
export function FilterBar({ withGrouping = false }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const tags = useProjectStore((s) => s.tags)
  const filter = useCartableStore((s) => s.filter)
  const groupBy = useCartableStore((s) => s.groupBy)
  const setFilter = useCartableStore((s) => s.setFilter)
  const resetFilter = useCartableStore((s) => s.resetFilter)
  const setGroupBy = useCartableStore((s) => s.setGroupBy)
  const povs = useMemo(() => distinctValues(nodes, 'pov'), [nodes])
  const locations = useMemo(() => distinctValues(nodes, 'location'), [nodes])
  const active = isFilterActive(filter)

  return (
    <div
      className="filter-bar"
      role="search"
      aria-label={t('filters.label')}
      data-testid="filter-bar"
    >
      <input
        type="search"
        className="field__input filter-bar__text"
        value={filter.text}
        placeholder={t('filters.text')}
        aria-label={t('filters.text')}
        data-testid="filter-text"
        onChange={(e) => setFilter({ text: e.target.value })}
      />
      <select
        className="field__input"
        aria-label={t('filters.kind')}
        value={filter.kind ?? ''}
        data-testid="filter-kind"
        onChange={(e) =>
          setFilter({ kind: e.target.value === '' ? null : (e.target.value as NodeKind) })
        }
      >
        <option value="">{t('filters.anyKind')}</option>
        {KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`outline.kind.${k}`)}
          </option>
        ))}
      </select>
      <select
        className="field__input"
        aria-label={t('filters.status')}
        value={filter.statusIds.length === 0 ? '' : String(filter.statusIds[0] ?? 'none')}
        data-testid="filter-status"
        onChange={(e) => {
          const v = e.target.value
          setFilter({ statusIds: v === '' ? [] : [v === 'none' ? null : Number(v)] })
        }}
      >
        <option value="">{t('filters.anyStatus')}</option>
        <option value="none">{t('outline.noStatus')}</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {tags.length > 0 && (
        <select
          className="field__input"
          aria-label={t('filters.tag')}
          value={filter.tagIds[0] ?? ''}
          data-testid="filter-tag"
          onChange={(e) =>
            setFilter({ tagIds: e.target.value === '' ? [] : [Number(e.target.value)] })
          }
        >
          <option value="">{t('filters.anyTag')}</option>
          {tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>
      )}
      {povs.length > 0 && (
        <select
          className="field__input"
          aria-label={t('filters.pov')}
          value={filter.pov}
          data-testid="filter-pov"
          onChange={(e) => setFilter({ pov: e.target.value })}
        >
          <option value="">{t('filters.anyPov')}</option>
          {povs.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      )}
      {locations.length > 0 && (
        <select
          className="field__input"
          aria-label={t('filters.location')}
          value={filter.location}
          data-testid="filter-location"
          onChange={(e) => setFilter({ location: e.target.value })}
        >
          <option value="">{t('filters.anyLocation')}</option>
          {locations.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      )}
      {withGrouping && (
        <label className="filter-bar__group">
          <span>{t('filters.groupBy')}</span>
          <select
            className="field__input"
            value={groupBy}
            data-testid="group-by"
            onChange={(e) => {
              if (isGroupBy(e.target.value)) setGroupBy(e.target.value)
            }}
          >
            {GROUP_BY_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {t(`filters.group.${g}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        className="btn btn--ghost"
        disabled={!active}
        onClick={resetFilter}
        data-testid="filter-reset"
      >
        <FilterX size={14} aria-hidden="true" /> {t('filters.reset')}
      </button>
    </div>
  )
}
