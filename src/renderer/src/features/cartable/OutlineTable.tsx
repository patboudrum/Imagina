import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, FileText, Layers } from 'lucide-react'
import type { NodeKind, NodeSummary } from '@shared/project'
import { ContextMenu } from '@renderer/components/ContextMenu'
import { formatNumber } from '@renderer/lib/format'
import { filterNodes, groupNodes, isFilterActive, type NodeGroup } from '@renderer/lib/node-filter'
import { buildOutline, subtreeWords } from '@renderer/lib/outline'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { FilterBar } from './FilterBar'
import { buildNodeMenu, openNode } from './node-actions'

const ICONS: Record<NodeKind, typeof FileText> = {
  part: Layers,
  chapter: BookOpen,
  scene: FileText
}

interface Row {
  node: NodeSummary
  depth: number
}

/**
 * Plan sous forme de tableau : toutes les colonnes de la fiche d'un coup d'œil, avec filtres et
 * regroupement (par statut, étiquette, point de vue ou lieu). Sans filtre ni regroupement, la
 * hiérarchie du manuscrit est conservée ; sinon la liste est à plat.
 */
export function OutlineTable(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const tags = useProjectStore((s) => s.tags)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const selectNode = useProjectStore((s) => s.selectNode)
  const updateNodeMeta = useProjectStore((s) => s.updateNodeMeta)
  const filter = useCartableStore((s) => s.filter)
  const groupBy = useCartableStore((s) => s.groupBy)
  const [menu, setMenu] = useState<{ x: number; y: number; id: number } | null>(null)

  const words = useMemo(() => subtreeWords(nodes), [nodes])
  const filtering = isFilterActive(filter)
  const flat = filtering || groupBy !== 'none'

  const groups: { group: NodeGroup; rows: Row[] }[] = useMemo(() => {
    const all = buildOutline(nodes)
    const depthOf = new Map(all.map((i) => [i.node.id, i.depth]))
    const visible = filterNodes(
      all.map((i) => i.node),
      filter
    )
    return groupNodes(visible, groupBy, statuses, tags).map((group) => ({
      group,
      rows: group.nodes.map((node) => ({ node, depth: flat ? 0 : (depthOf.get(node.id) ?? 0) }))
    }))
  }, [nodes, filter, groupBy, statuses, tags, flat])

  const shown = groups.flatMap((g) => g.rows)
  const totalShown = shown.reduce((sum, r) => sum + r.node.wordCount, 0)

  return (
    <div className="cartable-view" data-testid="outline-table">
      <FilterBar withGrouping />
      {shown.length === 0 ? (
        <div className="cartable-view__empty">
          <p className="panel-empty">{filtering ? t('table.noMatch') : t('outline.empty')}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="plan-table">
            <caption className="sr-only">{t('views.outlineHint')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('table.title')}</th>
                <th scope="col">{t('table.status')}</th>
                <th scope="col" className="num">
                  {t('table.words')}
                </th>
                <th scope="col" className="num">
                  {t('table.goal')}
                </th>
                <th scope="col">{t('table.tags')}</th>
                <th scope="col">{t('table.pov')}</th>
                <th scope="col">{t('table.location')}</th>
                <th scope="col">{t('table.date')}</th>
                <th scope="col">{t('table.synopsis')}</th>
              </tr>
            </thead>
            {groups.map(({ group, rows }) => (
              <tbody key={group.key}>
                {groupBy !== 'none' && (
                  <tr className="plan-table__group" data-testid={`group-${group.key}`}>
                    <th scope="rowgroup" colSpan={9}>
                      {group.color && (
                        <span className="color-dot" style={{ background: group.color }} />
                      )}{' '}
                      {group.label ?? t(`filters.none.${groupBy}`)}
                      <span className="plan-table__count">
                        {' '}
                        · {rows.length} ·{' '}
                        {t('status.words', {
                          count: rows.reduce((s, r) => s + r.node.wordCount, 0),
                          formatted: formatNumber(rows.reduce((s, r) => s + r.node.wordCount, 0))
                        })}
                      </span>
                    </th>
                  </tr>
                )}
                {rows.map(({ node, depth }) => {
                  const Icon = ICONS[node.kind]
                  const total = words.get(node.id) ?? node.wordCount
                  const active = node.id === selectedId
                  return (
                    <tr
                      key={node.id}
                      className={active ? 'plan-table__row--active' : undefined}
                      tabIndex={0}
                      aria-selected={active}
                      data-testid={`row-${node.id}`}
                      onClick={() => selectNode(node.id)}
                      onDoubleClick={() => openNode(node.id)}
                      onFocus={() => selectNode(node.id)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return
                        if (e.key === 'Enter') openNode(node.id)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        selectNode(node.id)
                        setMenu({ x: e.clientX, y: e.clientY, id: node.id })
                      }}
                    >
                      <th scope="row" className="plan-table__title">
                        <span style={{ paddingLeft: `calc(${depth} * var(--space-4))` }}>
                          <Icon size={13} aria-hidden="true" />{' '}
                          {node.title || t('outline.untitled')}
                        </span>
                      </th>
                      <td>
                        <select
                          className="plan-table__select"
                          value={node.statusId ?? ''}
                          aria-label={`${t('table.status')} : ${node.title}`}
                          data-testid={`row-status-${node.id}`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            void updateNodeMeta(node.id, {
                              statusId: e.target.value === '' ? null : Number(e.target.value)
                            }).catch(() => undefined)
                          }
                        >
                          <option value="">{t('outline.noStatus')}</option>
                          {statuses.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="num">{formatNumber(total)}</td>
                      <td className="num">
                        {node.wordGoal ? `${Math.round((total / node.wordGoal) * 100)} %` : ''}
                      </td>
                      <td>
                        {tags
                          .filter((tag) => node.tagIds.includes(tag.id))
                          .map((tag) => (
                            <span key={tag.id} className="card__tag">
                              <span className="color-dot" style={{ background: tag.color }} />
                              {tag.name}
                            </span>
                          ))}
                      </td>
                      <td>{node.pov}</td>
                      <td>{node.location}</td>
                      <td>{node.storyDate}</td>
                      <td className="plan-table__synopsis">{node.synopsis}</td>
                    </tr>
                  )
                })}
              </tbody>
            ))}
            <tfoot>
              <tr>
                <th scope="row">
                  {filtering
                    ? t('table.shownOf', {
                        shown: shown.length,
                        total: nodes.filter((n) => !n.trashed).length
                      })
                    : t('table.total', { count: shown.length })}
                </th>
                <td />
                <td className="num">{formatNumber(totalShown)}</td>
                <td colSpan={6} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={t('outline.more', { title: nodes.find((n) => n.id === menu.id)?.title ?? '' })}
          items={buildNodeMenu(t, menu.id)}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  )
}
