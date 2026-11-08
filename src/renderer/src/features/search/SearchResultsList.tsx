import { useTranslation } from 'react-i18next'
import { BookOpen, EyeOff, FileText, Users } from 'lucide-react'
import { excludedKey, EXCLUDE_ALL, type SearchGroup, type SearchHit } from '@shared/search'
import { useSearchStore } from '@renderer/store/search-store'
import { goToHit } from './search-actions'

const TARGET_ICONS = { node: FileText, entity: Users, research: BookOpen } as const

/** Nom du champ où se trouve une occurrence (« Texte », « Synopsis », « Âge »…). */
function fieldLabel(
  t: (key: string, options?: Record<string, unknown>) => string,
  hit: SearchHit
): string {
  const base = t(`search.fields.${hit.field}`)
  if (hit.field === 'field')
    return `${base} · ${t(`world.field.${hit.detail}`, { defaultValue: hit.detail })}`
  if (hit.field === 'custom') return `${base} · ${hit.detail.slice(hit.detail.indexOf(':') + 1)}`
  if (hit.field === 'timeline')
    return `${base} · ${t(`search.timeline.${hit.detail.split(':')[1]}`)}`
  if (hit.field === 'file') return `${base} · ${t(`search.fileParts.${hit.detail}`)}`
  return base
}

interface HitProps {
  group: SearchGroup
  hit: SearchHit
  replacing: boolean
}

function HitRow({ group, hit, replacing }: HitProps): React.JSX.Element {
  const { t } = useTranslation()
  const current = useSearchStore((s) => s.current)
  const excluded = useSearchStore((s) => s.excluded)
  const toggleExcluded = useSearchStore((s) => s.toggleExcluded)
  const isCurrent =
    current?.target === group.target && current.id === group.id && current.key === hit.key
  const canReplace = replacing && group.target === 'node'
  const included =
    !excluded.includes(excludedKey(group.id, hit.key)) &&
    !excluded.includes(excludedKey(group.id, EXCLUDE_ALL))
  const preview = canReplace && hit.replacement !== undefined

  return (
    <li className={`search-hit${isCurrent ? ' search-hit--current' : ''}`}>
      {canReplace && (
        <input
          type="checkbox"
          className="search-hit__check"
          checked={included}
          aria-label={t('search.results.includeHit')}
          onChange={() => toggleExcluded(group.id, hit.key)}
        />
      )}
      <button
        type="button"
        className="search-hit__button"
        aria-current={isCurrent ? 'true' : undefined}
        data-testid="search-hit"
        onClick={() => goToHit(group, hit)}
      >
        <span className="search-hit__field">{fieldLabel(t, hit)}</span>
        <span className="search-hit__context">
          {hit.before}
          {preview ? (
            <>
              <del className="search-hit__old">{hit.match}</del>
              <ins className="search-hit__new">{hit.replacement}</ins>
            </>
          ) : (
            <mark>{hit.match}</mark>
          )}
          {hit.after}
        </span>
      </button>
    </li>
  )
}

/** Résultats groupés par élément (scène, fiche, document), avec contexte surligné. */
export function SearchResultsList(): React.JSX.Element | null {
  const { t } = useTranslation()
  const results = useSearchStore((s) => s.results)
  const replaceMode = useSearchStore((s) => s.replaceMode)
  const excluded = useSearchStore((s) => s.excluded)
  const toggleGroupExcluded = useSearchStore((s) => s.toggleGroupExcluded)
  const excludeFromSearch = useSearchStore((s) => s.excludeFromSearch)
  if (!results || results.groups.length === 0) return null

  return (
    <ul className="search-groups" data-testid="search-results">
      {results.groups.map((group) => {
        const Icon = TARGET_ICONS[group.target]
        const hidden = group.hitCount - group.hits.length
        const canReplace = replaceMode && group.target === 'node'
        const groupIncluded = !excluded.includes(excludedKey(group.id, EXCLUDE_ALL))
        return (
          <li key={`${group.target}-${group.id}`} className="search-group">
            <div className="search-group__header">
              {canReplace && (
                <input
                  type="checkbox"
                  checked={groupIncluded}
                  aria-label={t('search.results.includeGroup', { title: group.title })}
                  onChange={() => toggleGroupExcluded(group.id)}
                />
              )}
              <Icon size={14} aria-hidden="true" />
              <span className="search-group__title">{group.title || t('outline.untitled')}</span>
              <span className="search-group__count">{group.hitCount}</span>
              {group.target === 'node' && !replaceMode && (
                <button
                  type="button"
                  className="search-icon-btn"
                  title={t('search.results.excludeNode')}
                  aria-label={t('search.results.excludeNodeNamed', { title: group.title })}
                  onClick={() => excludeFromSearch(group.id)}
                >
                  <EyeOff size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="search-group__path">
              {group.target === 'research'
                ? t(`research.kind.${group.path}`, { defaultValue: group.path })
                : group.path}
            </p>
            <ul className="search-hits">
              {group.hits.map((hit) => (
                <HitRow key={hit.key} group={group} hit={hit} replacing={replaceMode} />
              ))}
            </ul>
            {hidden > 0 && (
              <p className="search-group__more">{t('search.results.more', { count: hidden })}</p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
