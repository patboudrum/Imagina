import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronDown,
  ChevronRight,
  FolderCog,
  Link2,
  Quote,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  Upload
} from 'lucide-react'
import {
  filterResearchItems,
  hostOf,
  isResearchKind,
  RESEARCH_KINDS,
  RESEARCH_SORTS,
  isResearchSort,
  sortResearchItems,
  type ResearchItemSummary
} from '@shared/research'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { normalize } from '@renderer/lib/normalize'
import { useProjectStore } from '@renderer/store/project-store'
import { useResearchStore } from '@renderer/store/research-store'
import { KIND_ICONS } from './kinds'
import { useFileDrop } from './use-file-drop'

const DRAG_TYPE = 'application/x-imagina-research'

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })

function firstLine(text: string): string {
  return (
    text
      .split('\n')
      .find((line) => line.trim() !== '')
      ?.trim() ?? ''
  )
}

/** Seconde ligne d'un document dans la liste. */
function subtitleOf(item: ResearchItemSummary): string {
  switch (item.kind) {
    case 'url':
      return hostOf(item.url) || firstLine(item.excerpt)
    case 'quote':
      return item.source || firstLine(item.excerpt)
    case 'note':
      return firstLine(item.excerpt)
    default:
      return item.caption || item.fileName
  }
}

/** Panneau de navigation de la Recherche : création, recherche, dossiers, filtres, liste, corbeille. */
export function ResearchNav(): React.JSX.Element {
  const { t } = useTranslation()
  const items = useResearchStore((s) => s.items)
  const folders = useResearchStore((s) => s.folders)
  const selectedId = useResearchStore((s) => s.selectedId)
  const folderFilter = useResearchStore((s) => s.folderFilter)
  const kindFilter = useResearchStore((s) => s.kindFilter)
  const tagFilter = useResearchStore((s) => s.tagFilter)
  const query = useResearchStore((s) => s.query)
  const sort = useResearchStore((s) => s.sort)
  const trashOpen = useResearchStore((s) => s.trashOpen)
  const importing = useResearchStore((s) => s.importing)
  const select = useResearchStore((s) => s.select)
  const setFolderFilter = useResearchStore((s) => s.setFolderFilter)
  const setKindFilter = useResearchStore((s) => s.setKindFilter)
  const setTagFilter = useResearchStore((s) => s.setTagFilter)
  const setQuery = useResearchStore((s) => s.setQuery)
  const setSort = useResearchStore((s) => s.setSort)
  const setTrashOpen = useResearchStore((s) => s.setTrashOpen)
  const setFoldersDialog = useResearchStore((s) => s.setFoldersDialog)
  const createItem = useResearchStore((s) => s.createItem)
  const chooseFiles = useResearchStore((s) => s.chooseFiles)
  const importFiles = useResearchStore((s) => s.importFiles)
  const updateItem = useResearchStore((s) => s.updateItem)
  const trashItem = useResearchStore((s) => s.trashItem)
  const restoreItem = useResearchStore((s) => s.restoreItem)
  const purgeItem = useResearchStore((s) => s.purgeItem)
  const emptyTrash = useResearchStore((s) => s.emptyTrash)
  const tags = useProjectStore((s) => s.tags)
  const [purging, setPurging] = useState<number | 'all' | null>(null)
  const [dropTarget, setDropTarget] = useState<'none' | number | null>(null)
  const drop = useFileDrop((files) => void importFiles(files))

  const active = items.filter((i) => !i.trashed)
  const trashed = items.filter((i) => i.trashed)
  const visible = useMemo(
    () =>
      sortResearchItems(
        filterResearchItems(
          items,
          {
            folder: folderFilter,
            kinds: kindFilter,
            tagId: tagFilter,
            query: normalize(query).trim()
          },
          normalize
        ),
        sort,
        (a, b) => collator.compare(a, b)
      ),
    [items, folderFilter, kindFilter, tagFilter, query, sort]
  )
  const usedTags = tags.filter((tag) => active.some((i) => i.tagIds.includes(tag.id)))
  const purgeTarget = typeof purging === 'number' ? items.find((i) => i.id === purging) : null
  const filtered =
    folderFilter !== 'all' || kindFilter.length > 0 || tagFilter !== null || query.trim() !== ''

  /** Chip de dossier, cible de dépôt d'un document glissé depuis la liste. */
  const folderChip = (
    key: 'all' | 'none' | number,
    label: string,
    count: number,
    testId: string
  ): React.JSX.Element => {
    const on = folderFilter === key
    const target = key === 'all' ? null : key
    return (
      <button
        key={String(key)}
        type="button"
        className={`chip${on ? ' chip--on' : ''}${dropTarget === key ? ' chip--drop' : ''}`}
        aria-pressed={on}
        data-testid={testId}
        onClick={() => setFolderFilter(key)}
        onDragOver={(e) => {
          if (key === 'all' || !e.dataTransfer.types.includes(DRAG_TYPE)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          setDropTarget(key)
        }}
        onDragLeave={() => setDropTarget((current) => (current === key ? null : current))}
        onDrop={(e) => {
          setDropTarget(null)
          const id = Number(e.dataTransfer.getData(DRAG_TYPE))
          if (key === 'all' || !Number.isInteger(id) || id <= 0) return
          e.preventDefault()
          void updateItem(id, { folderId: target === 'none' ? null : target }).catch(
            () => undefined
          )
        }}
      >
        {label}
        <span className="research-chip__count">{count}</span>
      </button>
    )
  }

  const quickCreate = (kind: 'note' | 'url' | 'quote'): void => {
    void createItem(kind, t(`research.newTitle.${kind}`))
  }

  return (
    <div className="research-nav" data-testid="research-nav" {...drop.props}>
      <div className="research-nav__create" role="group" aria-label={t('research.nav.create')}>
        <button
          type="button"
          className="btn"
          data-testid="research-new-note"
          onClick={() => quickCreate('note')}
        >
          <StickyNote size={14} aria-hidden="true" /> {t('research.kind.note')}
        </button>
        <button
          type="button"
          className="btn"
          data-testid="research-new-url"
          onClick={() => quickCreate('url')}
        >
          <Link2 size={14} aria-hidden="true" /> {t('research.kind.url')}
        </button>
        <button
          type="button"
          className="btn"
          data-testid="research-new-quote"
          onClick={() => quickCreate('quote')}
        >
          <Quote size={14} aria-hidden="true" /> {t('research.kind.quote')}
        </button>
        <button
          type="button"
          className="btn btn--primary"
          disabled={importing}
          data-testid="research-import"
          onClick={() => void chooseFiles()}
        >
          <Upload size={14} aria-hidden="true" /> {t('research.nav.import')}
        </button>
      </div>

      <div className="world-nav__search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          className="field__input"
          value={query}
          placeholder={t('research.nav.search')}
          aria-label={t('research.nav.search')}
          data-testid="research-search"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="research-nav__section">
        <div className="field__head">
          <span className="field__label" id="research-folders-label">
            {t('research.folders.label')}
          </span>
          <button
            type="button"
            className="link-btn"
            data-testid="research-manage-folders"
            onClick={() => setFoldersDialog(true)}
          >
            <FolderCog size={12} aria-hidden="true" /> {t('common.manage')}
          </button>
        </div>
        <div className="chips" role="group" aria-labelledby="research-folders-label">
          {folderChip('all', t('common.all'), active.length, 'research-folder-all')}
          {folderChip(
            'none',
            t('research.folders.none'),
            active.filter((i) => i.folderId === null).length,
            'research-folder-none'
          )}
          {folders.map((f) =>
            folderChip(
              f.id,
              f.name,
              active.filter((i) => i.folderId === f.id).length,
              `research-folder-${f.id}`
            )
          )}
        </div>
      </div>

      {usedTags.length > 0 && (
        <div className="research-nav__section">
          <span className="field__label" id="research-tags-filter">
            {t('inspector.tags')}
          </span>
          <div className="chips" role="group" aria-labelledby="research-tags-filter">
            {usedTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className={`chip${tagFilter === tag.id ? ' chip--on' : ''}`}
                aria-pressed={tagFilter === tag.id}
                data-testid={`research-filter-tag-${tag.id}`}
                onClick={() => setTagFilter(tagFilter === tag.id ? null : tag.id)}
              >
                <span className="color-dot" style={{ background: tag.color }} aria-hidden="true" />
                {tag.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="research-nav__selects">
        <select
          className="field__input"
          value={kindFilter[0] ?? ''}
          aria-label={t('research.nav.kindFilter')}
          data-testid="research-kind-filter"
          onChange={(e) => setKindFilter(isResearchKind(e.target.value) ? [e.target.value] : [])}
        >
          <option value="">{t('research.nav.allKinds')}</option>
          {RESEARCH_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`research.kind.${kind}`)}
            </option>
          ))}
        </select>
        <select
          className="field__input"
          value={sort}
          aria-label={t('research.nav.sort')}
          data-testid="research-sort"
          onChange={(e) => {
            if (isResearchSort(e.target.value)) setSort(e.target.value)
          }}
        >
          {RESEARCH_SORTS.map((s) => (
            <option key={s} value={s}>
              {t(`research.sort.${s}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="research-nav__list" data-testid="research-list">
        {visible.length === 0 && (
          <p className="panel-empty">
            {filtered ? t('research.nav.noResult') : t('research.nav.empty')}
          </p>
        )}
        <ul className="research-list">
          {visible.map((item) => {
            const Icon = KIND_ICONS[item.kind]
            const subtitle = subtitleOf(item)
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`research-row${item.id === selectedId ? ' research-row--active' : ''}`}
                  aria-current={item.id === selectedId ? 'true' : undefined}
                  draggable
                  data-testid={`research-row-${item.id}`}
                  onClick={() => select(item.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_TYPE, String(item.id))
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Delete') {
                      e.preventDefault()
                      void trashItem(item.id)
                    }
                  }}
                >
                  <Icon size={15} aria-hidden="true" className="research-row__icon" />
                  <span className="research-row__text">
                    <span className="research-row__title">
                      {item.title || t('research.untitled')}
                    </span>
                    {subtitle && <span className="research-row__subtitle">{subtitle}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {trashed.length > 0 && (
        <section className="world-trash" data-testid="research-trash-section">
          <button
            type="button"
            className="world-trash__toggle"
            aria-expanded={trashOpen}
            data-testid="research-trash-toggle"
            onClick={() => setTrashOpen(!trashOpen)}
          >
            {trashOpen ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronRight size={14} aria-hidden="true" />
            )}
            <Trash2 size={14} aria-hidden="true" />
            {t('research.trash.title', { count: trashed.length })}
          </button>
          {trashOpen && (
            <>
              <ul className="world-trash__list">
                {trashed.map((item) => (
                  <li key={item.id} className="world-trash__row">
                    <span className="world-trash__name">
                      {item.title || t('research.untitled')}
                    </span>
                    <button
                      type="button"
                      className="tool-btn"
                      aria-label={t('research.trash.restore', { name: item.title })}
                      data-testid={`research-restore-${item.id}`}
                      onClick={() => void restoreItem(item.id)}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      aria-label={t('research.trash.purge', { name: item.title })}
                      data-testid={`research-purge-${item.id}`}
                      onClick={() => setPurging(item.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="btn btn--ghost"
                data-testid="research-empty-trash"
                onClick={() => setPurging('all')}
              >
                {t('research.trash.empty')}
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
              ? t('research.trash.emptyTitle', { count: trashed.length })
              : t('research.trash.purgeTitle', {
                  name: purgeTarget?.title || t('research.untitled')
                })
          }
          text={t('research.trash.purgeText')}
          confirmLabel={t('common.delete')}
          onCancel={() => setPurging(null)}
          onConfirm={() => {
            const target = purging
            setPurging(null)
            if (target === 'all') void emptyTrash()
            else void purgeItem(target)
          }}
        />
      )}
    </div>
  )
}
