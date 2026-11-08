import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { WORLD_LIMITS } from '@shared/world'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { useWorldStore } from '@renderer/store/world-store'
import { buildGroups, matchesQuery } from './world-list'

/** Panneau de navigation du Monde : création rapide, recherche, filtre, liste, corbeille. */
export function WorldNav(): React.JSX.Element {
  const { t } = useTranslation()
  const categories = useWorldStore((s) => s.categories)
  const entities = useWorldStore((s) => s.entities)
  const selectedId = useWorldStore((s) => s.selectedId)
  const categoryFilter = useWorldStore((s) => s.categoryFilter)
  const query = useWorldStore((s) => s.query)
  const trashOpen = useWorldStore((s) => s.trashOpen)
  const select = useWorldStore((s) => s.select)
  const setQuery = useWorldStore((s) => s.setQuery)
  const setCategoryFilter = useWorldStore((s) => s.setCategoryFilter)
  const setTrashOpen = useWorldStore((s) => s.setTrashOpen)
  const setCategoryDialog = useWorldStore((s) => s.setCategoryDialog)
  const createEntity = useWorldStore((s) => s.createEntity)
  const restoreEntity = useWorldStore((s) => s.restoreEntity)
  const purgeEntity = useWorldStore((s) => s.purgeEntity)
  const emptyTrash = useWorldStore((s) => s.emptyTrash)

  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState<number | null>(null)
  const [purging, setPurging] = useState<number | 'all' | null>(null)

  const targetCategory =
    categoryFilter ?? newCategory ?? categories.find((c) => c.kind === 'character')?.id ?? null
  const groups = buildGroups(categories, entities, { query, categoryFilter })
  const visibleCount = groups.reduce((n, g) => n + g.rows.length, 0)
  const trashed = entities.filter((e) => e.trashed)
  const purgeTarget = typeof purging === 'number' ? entities.find((e) => e.id === purging) : null

  const create = async (): Promise<void> => {
    const name = newName.trim()
    if (name === '' || targetCategory === null) return
    if ((await createEntity(targetCategory, name)) !== null) {
      setNewName('')
      setQuery('')
    }
  }

  return (
    <div className="world-nav" data-testid="world-nav">
      <form
        className="world-nav__create"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <input
          className="field__input"
          value={newName}
          maxLength={WORLD_LIMITS.name}
          placeholder={t('world.nav.newPlaceholder')}
          aria-label={t('world.nav.newPlaceholder')}
          data-testid="world-new-name"
          onChange={(e) => setNewName(e.target.value)}
        />
        <select
          className="field__input"
          value={targetCategory ?? ''}
          aria-label={t('world.nav.newCategory')}
          data-testid="world-new-category"
          disabled={categoryFilter !== null}
          onChange={(e) => setNewCategory(Number(e.target.value))}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.singular}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={newName.trim() === '' || targetCategory === null}
          aria-label={t('world.nav.create')}
          title={t('world.nav.create')}
          data-testid="world-create"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </form>

      <div className="world-nav__search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          className="field__input"
          value={query}
          placeholder={t('world.nav.search')}
          aria-label={t('world.nav.search')}
          data-testid="world-search"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="chips" role="group" aria-label={t('world.nav.filter')}>
        <button
          type="button"
          className={`chip${categoryFilter === null ? ' chip--on' : ''}`}
          aria-pressed={categoryFilter === null}
          onClick={() => setCategoryFilter(null)}
        >
          {t('common.all')}
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`chip${categoryFilter === c.id ? ' chip--on' : ''}`}
            aria-pressed={categoryFilter === c.id}
            data-testid={`world-filter-${c.id}`}
            onClick={() => setCategoryFilter(categoryFilter === c.id ? null : c.id)}
          >
            <span className="color-dot" style={{ background: c.color }} aria-hidden="true" />
            {c.name}
          </button>
        ))}
        <button
          type="button"
          className="chip"
          data-testid="world-new-category-btn"
          onClick={() => setCategoryDialog('new')}
        >
          <Plus size={12} aria-hidden="true" /> {t('world.nav.newCategoryBtn')}
        </button>
      </div>

      <div className="world-nav__list" data-testid="world-list">
        {groups.map(({ category, rows }) => (
          <section key={category.id} className="world-group" aria-label={category.name}>
            <div className="world-group__head">
              <span
                className="color-dot"
                style={{ background: category.color }}
                aria-hidden="true"
              />
              <h3 className="world-group__title">
                {category.name} <span className="world-group__count">{rows.length}</span>
              </h3>
              <button
                type="button"
                className="tool-btn"
                aria-label={t('world.nav.editCategory', { name: category.name })}
                data-testid={`world-edit-category-${category.id}`}
                onClick={() => setCategoryDialog(category.id)}
              >
                <Pencil size={13} aria-hidden="true" />
              </button>
            </div>
            {rows.length === 0 && query.trim() === '' && (
              <p className="panel-empty world-group__empty">{t('world.nav.emptyGroup')}</p>
            )}
            <ul className="world-group__list">
              {rows.map(({ entity, depth }) => (
                <li key={entity.id}>
                  <button
                    type="button"
                    className={`world-row${entity.id === selectedId ? ' world-row--active' : ''}`}
                    style={{ paddingLeft: `calc(var(--space-3) + ${depth} * var(--space-4))` }}
                    aria-current={entity.id === selectedId ? 'true' : undefined}
                    data-testid={`world-row-${entity.id}`}
                    onClick={() => select(entity.id)}
                  >
                    <span className="world-row__name">{entity.name}</span>
                    {entity.summary && <span className="world-row__summary">{entity.summary}</span>}
                    {entity.scenes > 0 && (
                      <span
                        className="world-row__scenes"
                        title={t('world.nav.scenes', { count: entity.scenes })}
                      >
                        {entity.scenes}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {query.trim() !== '' && visibleCount === 0 && (
          <p className="panel-empty">{t('world.nav.noResult')}</p>
        )}
      </div>

      {trashed.length > 0 && (
        <section className="world-trash" data-testid="world-trash">
          <button
            type="button"
            className="world-trash__toggle"
            aria-expanded={trashOpen}
            onClick={() => setTrashOpen(!trashOpen)}
          >
            {trashOpen ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronRight size={14} aria-hidden="true" />
            )}
            <Trash2 size={14} aria-hidden="true" />
            {t('world.trash.title', { count: trashed.length })}
          </button>
          {trashOpen && (
            <>
              <ul className="world-trash__list">
                {trashed
                  .filter((e) => matchesQuery(e, query))
                  .map((entity) => (
                    <li key={entity.id} className="world-trash__row">
                      <span className="world-trash__name">{entity.name}</span>
                      <button
                        type="button"
                        className="tool-btn"
                        aria-label={t('world.trash.restore', { name: entity.name })}
                        data-testid={`world-restore-${entity.id}`}
                        onClick={() => void restoreEntity(entity.id)}
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="tool-btn"
                        aria-label={t('world.trash.purge', { name: entity.name })}
                        data-testid={`world-purge-${entity.id}`}
                        onClick={() => setPurging(entity.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
              </ul>
              <button
                type="button"
                className="btn btn--ghost"
                data-testid="world-empty-trash"
                onClick={() => setPurging('all')}
              >
                {t('world.trash.empty')}
              </button>
            </>
          )}
        </section>
      )}

      {purging !== null && (
        <ConfirmDialog
          danger
          title={
            purging === 'all'
              ? t('world.trash.emptyTitle', { count: trashed.length })
              : t('world.trash.purgeTitle', { name: purgeTarget?.name ?? '' })
          }
          text={t('world.trash.purgeText')}
          confirmLabel={t('common.delete')}
          onCancel={() => setPurging(null)}
          onConfirm={() => {
            const target = purging
            setPurging(null)
            if (target === 'all') void emptyTrash()
            else void purgeEntity(target)
          }}
        />
      )}
    </div>
  )
}
