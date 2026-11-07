import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, FileText, Layers, MoreHorizontal } from 'lucide-react'
import { childrenOf, resolveDrop, type DropZone } from '@shared/outline-ops'
import type { NodeKind, NodeSummary } from '@shared/project'
import { LIMITS } from '@shared/validation'
import { ContextMenu } from '@renderer/components/ContextMenu'
import { ProgressBar } from '@renderer/components/ProgressBar'
import { formatNumber } from '@renderer/lib/format'
import { ancestorsOf, subtreeWords } from '@renderer/lib/outline'
import { filterNodes, isFilterActive } from '@renderer/lib/node-filter'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { FilterBar } from './FilterBar'
import { MetaField } from './MetaField'
import { buildNodeMenu, openNode } from './node-actions'

const ICONS: Record<NodeKind, typeof FileText> = {
  part: Layers,
  chapter: BookOpen,
  scene: FileText
}

/** Conteneur dont on affiche les cartes : l'élément sélectionné s'il en est un, sinon le parent de la scène. */
function currentContainer(
  nodes: readonly NodeSummary[],
  selected: NodeSummary | undefined
): number | null {
  if (!selected) return null
  return selected.kind === 'scene' ? selected.parentId : selected.id
}

/**
 * Cartes de synopsis (corkboard) : les enfants du conteneur courant sous forme de fiches
 * réordonnables par glisser-déposer, synopsis modifiable directement.
 */
export function Corkboard(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const tags = useProjectStore((s) => s.tags)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const selectNode = useProjectStore((s) => s.selectNode)
  const dropNode = useProjectStore((s) => s.dropNode)
  const createNode = useProjectStore((s) => s.createNode)
  const filter = useCartableStore((s) => s.filter)

  const selected = nodes.find((n) => n.id === selectedId && !n.trashed)
  const containerId = currentContainer(nodes, selected)
  const container = nodes.find((n) => n.id === containerId)
  const crumbs = useMemo(
    () => (container ? [...ancestorsOf(nodes, container.id), container] : []),
    [nodes, container]
  )
  const words = useMemo(() => subtreeWords(nodes), [nodes])
  const children = useMemo(() => childrenOf(nodes, containerId), [nodes, containerId])
  const shown = useMemo(() => filterNodes(children, filter), [children, filter])
  const filtering = isFilterActive(filter)

  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<{ id: number; zone: DropZone } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; id: number } | null>(null)

  const childKind: NodeKind | null =
    container === undefined
      ? null
      : container.kind === 'part'
        ? 'chapter'
        : container.kind === 'chapter'
          ? 'scene'
          : null

  return (
    <div className="cartable-view" data-testid="corkboard">
      <nav className="crumbs" aria-label={t('cards.path')}>
        <button type="button" className="crumbs__item" onClick={() => selectNode(null)}>
          {t('cards.root')}
        </button>
        {crumbs.map((c) => (
          <span key={c.id} className="crumbs__sep-wrap">
            <span aria-hidden="true" className="crumbs__sep">
              ›
            </span>
            <button type="button" className="crumbs__item" onClick={() => selectNode(c.id)}>
              {c.title || t('outline.untitled')}
            </button>
          </span>
        ))}
      </nav>
      <FilterBar />

      {shown.length === 0 ? (
        <div className="cartable-view__empty">
          <p className="panel-empty">{filtering ? t('cards.noMatch') : t('cards.empty')}</p>
          {!filtering && (container === undefined || childKind !== null) && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (container) selectNode(container.id)
                void createNode(childKind ?? 'chapter')
              }}
            >
              {t(`cards.add.${childKind ?? 'chapter'}`)}
            </button>
          )}
        </div>
      ) : (
        <ul className="cards" data-testid="cards">
          {shown.map((node) => {
            const Icon = ICONS[node.kind]
            const status = statuses.find((s) => s.id === node.statusId)
            const ownTags = tags.filter((tag) => node.tagIds.includes(tag.id))
            const total = words.get(node.id) ?? node.wordCount
            const active = node.id === selectedId
            const drop = over?.id === node.id && dragId !== null ? over.zone : null
            return (
              <li
                key={node.id}
                className={`card${active ? ' card--active' : ''}${
                  dragId === node.id ? ' card--dragging' : ''
                }${drop ? ` card--drop-${drop}` : ''}`}
                style={status ? { borderTopColor: status.color } : undefined}
                data-testid={`card-${node.id}`}
                onClick={() => selectNode(node.id)}
                onDoubleClick={() => {
                  if (node.kind === 'scene') openNode(node.id)
                  else selectNode(node.id)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  selectNode(node.id)
                  setMenu({ x: e.clientX, y: e.clientY, id: node.id })
                }}
                onDragOver={(e) => {
                  if (dragId === null || dragId === node.id) return
                  const rect = e.currentTarget.getBoundingClientRect()
                  const zone: DropZone = e.clientX - rect.left < rect.width / 2 ? 'before' : 'after'
                  if (!resolveDrop(nodes, dragId, node.id, zone)) return
                  e.preventDefault()
                  if (over?.id !== node.id || over.zone !== zone) setOver({ id: node.id, zone })
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const target = over
                  setDragId(null)
                  setOver(null)
                  if (dragId !== null && target) void dropNode(dragId, target.id, target.zone)
                }}
              >
                <header
                  className="card__head"
                  // Seul l'en-tête déplace la carte : le synopsis reste sélectionnable à la souris.
                  draggable={!filtering}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', String(node.id))
                    const card = e.currentTarget.closest('li')
                    if (card) e.dataTransfer.setDragImage(card, 16, 16)
                    setDragId(node.id)
                  }}
                  onDragEnd={() => {
                    setDragId(null)
                    setOver(null)
                  }}
                >
                  <Icon size={14} aria-hidden="true" />
                  <button
                    type="button"
                    className="card__title"
                    onClick={(e) => {
                      e.stopPropagation()
                      selectNode(node.id)
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      openNode(node.id)
                    }}
                  >
                    {node.title || t('outline.untitled')}
                  </button>
                  <button
                    type="button"
                    className="outline__more outline__more--visible"
                    aria-label={t('outline.more', { title: node.title || t('outline.untitled') })}
                    onClick={(e) => {
                      e.stopPropagation()
                      selectNode(node.id)
                      const rect = e.currentTarget.getBoundingClientRect()
                      setMenu({ x: rect.left, y: rect.bottom, id: node.id })
                    }}
                  >
                    <MoreHorizontal size={14} aria-hidden="true" />
                  </button>
                </header>
                <div className="card__body" onClick={(e) => e.stopPropagation()}>
                  <MetaField
                    key={`card-syn-${node.id}`}
                    nodeId={node.id}
                    field="synopsis"
                    value={node.synopsis}
                    label={t('inspector.synopsis')}
                    hideLabel
                    multiline
                    rows={4}
                    maxLength={LIMITS.nodeSynopsis}
                    className="card__synopsis"
                    testId={`card-synopsis-${node.id}`}
                  />
                </div>
                <footer className="card__foot">
                  {status && (
                    <span className="card__status">
                      <span className="color-dot" style={{ background: status.color }} />
                      {status.name}
                    </span>
                  )}
                  {ownTags.map((tag) => (
                    <span key={tag.id} className="card__tag" title={tag.name}>
                      <span className="color-dot" style={{ background: tag.color }} />
                      {tag.name}
                    </span>
                  ))}
                  <span className="card__words">
                    {t('status.words', { count: total, formatted: formatNumber(total) })}
                  </span>
                </footer>
                {node.wordGoal !== null && node.wordGoal > 0 && (
                  <ProgressBar
                    ratio={Math.min(1, total / node.wordGoal)}
                    reached={total >= node.wordGoal}
                    label={t('goals.scene')}
                  />
                )}
              </li>
            )
          })}
        </ul>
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
