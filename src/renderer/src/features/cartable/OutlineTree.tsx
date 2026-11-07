import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, ChevronDown, ChevronRight, FileText, Layers, MoreHorizontal } from 'lucide-react'
import { resolveDrop, type DropZone } from '@shared/outline-ops'
import type { NodeKind, NodeSummary } from '@shared/project'
import { ContextMenu } from '@renderer/components/ContextMenu'
import { formatNumber } from '@renderer/lib/format'
import { buildOutline, subtreeWords } from '@renderer/lib/outline'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { buildNodeMenu, openNode, startRename } from './node-actions'

const KIND_ICONS: Record<NodeKind, typeof FileText> = {
  part: Layers,
  chapter: BookOpen,
  scene: FileText
}

interface MenuState {
  x: number
  y: number
  id: number
}

interface DropTarget {
  id: number
  zone: DropZone
}

/** Détermine la zone visée dans une ligne : haut, bas, ou au milieu (« dedans »). */
function zoneAt(event: React.DragEvent, element: HTMLElement): DropZone {
  const rect = element.getBoundingClientRect()
  const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1)
  if (ratio < 0.3) return 'before'
  if (ratio > 0.7) return 'after'
  return 'inside'
}

/**
 * Zone de dépôt retenue pour la ligne survolée. Au milieu d'une ligne on vise « dedans » ; si
 * l'élément ne peut pas y entrer (hiérarchie), on retombe sur le bord le plus proche.
 */
function acceptedZone(
  nodes: readonly NodeSummary[],
  dragId: number,
  targetId: number,
  event: React.DragEvent,
  element: HTMLElement
): DropZone | null {
  const zone = zoneAt(event, element)
  const rect = element.getBoundingClientRect()
  const nearest: DropZone = event.clientY - rect.top < rect.height / 2 ? 'before' : 'after'
  const candidates: DropZone[] = zone === 'inside' ? ['inside', nearest] : [zone]
  return candidates.find((z) => resolveDrop(nodes, dragId, targetId, z) !== null) ?? null
}

/** Titre modifiable sur place (Entrée valide, Échap annule). */
function RenameField({ node }: { node: NodeSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const renameNode = useProjectStore((s) => s.renameNode)
  const [value, setValue] = useState(node.title)
  const done = useRef(false)

  const finish = (commit: boolean): void => {
    if (done.current) return
    done.current = true
    useCartableStore.getState().startRename(null)
    const clean = value.trim()
    if (commit && clean !== node.title) void renameNode(node.id, clean)
  }

  return (
    <input
      className="outline__rename"
      autoFocus
      value={value}
      aria-label={t('outline.renameLabel', { title: node.title })}
      data-testid="outline-rename"
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(true)
        if (e.key === 'Escape') finish(false)
      }}
    />
  )
}

/**
 * Arborescence du manuscrit : repliable, réorganisable par glisser-déposer ou au clavier
 * (Alt + flèches), menu contextuel, renommage sur place, statut visible.
 */
export function OutlineTree(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const selectNode = useProjectStore((s) => s.selectNode)
  const dropNode = useProjectStore((s) => s.dropNode)
  const stepNode = useProjectStore((s) => s.stepNode)
  const trashNode = useProjectStore((s) => s.trashNode)
  const collapsedList = useCartableStore((s) => s.collapsed)
  const toggleCollapsed = useCartableStore((s) => s.toggleCollapsed)
  const renamingId = useCartableStore((s) => s.renamingId)

  const collapsed = useMemo(() => new Set(collapsedList), [collapsedList])
  const items = useMemo(() => buildOutline(nodes, collapsed), [nodes, collapsed])
  const words = useMemo(() => subtreeWords(nodes), [nodes])
  const statusColor = useMemo(() => new Map(statuses.map((s) => [s.id, s.color])), [statuses])

  const [menu, setMenu] = useState<MenuState | null>(null)
  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<DropTarget | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  // La ligne sélectionnée reste visible (sélection par clavier, création, restauration…).
  useEffect(() => {
    if (selectedId === null) return
    document.getElementById(`tree-node-${selectedId}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedId, items.length])

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (renamingId !== null || selectedId === null) {
      if (selectedId === null && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const first = items[0]
        if (first) selectNode(first.node.id)
        e.preventDefault()
      }
      return
    }
    const index = items.findIndex((i) => i.node.id === selectedId)
    const current = items[index]
    if (!current) return
    const node = current.node

    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const direction =
        e.key === 'ArrowUp'
          ? 'up'
          : e.key === 'ArrowDown'
            ? 'down'
            : e.key === 'ArrowRight'
              ? 'indent'
              : e.key === 'ArrowLeft'
                ? 'outdent'
                : null
      if (direction) {
        e.preventDefault()
        void stepNode(node.id, direction)
      }
      return
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (items[index + 1]) selectNode(items[index + 1]!.node.id)
        break
      case 'ArrowUp':
        e.preventDefault()
        if (items[index - 1]) selectNode(items[index - 1]!.node.id)
        break
      case 'ArrowRight':
        if (current.hasChildren && collapsed.has(node.id)) {
          e.preventDefault()
          toggleCollapsed(node.id)
        }
        break
      case 'ArrowLeft':
        e.preventDefault()
        if (current.hasChildren && !collapsed.has(node.id)) toggleCollapsed(node.id)
        else if (node.parentId !== null) selectNode(node.parentId)
        break
      case 'Enter':
        e.preventDefault()
        openNode(node.id)
        break
      case 'F2':
        e.preventDefault()
        startRename(node.id)
        break
      case 'Delete':
        e.preventDefault()
        void trashNode(node.id)
        break
      case 'ContextMenu': {
        e.preventDefault()
        const row = document.getElementById(`tree-node-${node.id}`)?.getBoundingClientRect()
        setMenu({ x: row?.left ?? 0, y: row?.bottom ?? 0, id: node.id })
        break
      }
    }
  }

  const finishDrag = (): void => {
    setDragId(null)
    setOver(null)
  }

  if (items.length === 0) {
    return <p className="panel-empty">{t('outline.empty')}</p>
  }

  return (
    <>
      <ul
        ref={listRef}
        className="outline__list"
        role="tree"
        tabIndex={0}
        aria-label={t('outline.treeLabel')}
        aria-activedescendant={selectedId === null ? undefined : `tree-node-${selectedId}`}
        data-testid="outline-list"
        onKeyDown={onKeyDown}
        onDragOver={(e) => {
          // Zone vide sous la liste : on dépose à la fin de la racine.
          if (dragId !== null && e.target === e.currentTarget) e.preventDefault()
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
        }}
      >
        {items.map(({ node, depth, hasChildren }) => {
          const Icon = KIND_ICONS[node.kind]
          const active = node.id === selectedId
          const isCollapsed = collapsed.has(node.id)
          const dropClass =
            over?.id === node.id && dragId !== null ? ` outline__row--drop-${over.zone}` : ''
          const color = node.statusId === null ? undefined : statusColor.get(node.statusId)
          return (
            <li
              key={node.id}
              id={`tree-node-${node.id}`}
              role="treeitem"
              aria-level={depth + 1}
              aria-selected={active}
              aria-expanded={hasChildren ? !isCollapsed : undefined}
              data-testid={`tree-node-${node.id}`}
              data-kind={node.kind}
            >
              <div
                className={`outline__row${active ? ' outline__row--active' : ''}${
                  dragId === node.id ? ' outline__row--dragging' : ''
                }${dropClass}`}
                style={{ paddingLeft: `calc(var(--space-1) + ${depth} * var(--space-4))` }}
                draggable={renamingId !== node.id}
                onClick={() => selectNode(node.id)}
                onDoubleClick={() => {
                  if (node.kind === 'scene') openNode(node.id)
                  else toggleCollapsed(node.id)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  selectNode(node.id)
                  setMenu({ x: e.clientX, y: e.clientY, id: node.id })
                }}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', String(node.id))
                  setDragId(node.id)
                }}
                onDragEnd={finishDrag}
                onDragOver={(e) => {
                  if (dragId === null) return
                  const accepted = acceptedZone(nodes, dragId, node.id, e, e.currentTarget)
                  if (!accepted) {
                    setOver(null)
                    return
                  }
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (over?.id !== node.id || over.zone !== accepted) {
                    setOver({ id: node.id, zone: accepted })
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const target = over
                  finishDrag()
                  if (dragId !== null && target) void dropNode(dragId, target.id, target.zone)
                }}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    className="outline__chevron"
                    tabIndex={-1}
                    aria-label={isCollapsed ? t('outline.expand') : t('outline.collapse')}
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleCollapsed(node.id)
                    }}
                  >
                    {isCollapsed ? (
                      <ChevronRight size={14} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={14} aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <span className="outline__chevron" aria-hidden="true" />
                )}
                <Icon size={14} aria-hidden="true" className="outline__kind" />
                {color && (
                  <span
                    className="color-dot"
                    style={{ background: color }}
                    title={statuses.find((s) => s.id === node.statusId)?.name}
                    data-testid={`tree-status-${node.id}`}
                  />
                )}
                {renamingId === node.id ? (
                  <RenameField node={node} />
                ) : (
                  <span className="outline__title">{node.title || t('outline.untitled')}</span>
                )}
                <span className="outline__words">{formatNumber(words.get(node.id) ?? 0)}</span>
                <button
                  type="button"
                  className="outline__more"
                  tabIndex={-1}
                  aria-label={t('outline.more', { title: node.title || t('outline.untitled') })}
                  data-testid={`tree-more-${node.id}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    selectNode(node.id)
                    const rect = e.currentTarget.getBoundingClientRect()
                    setMenu({ x: rect.left, y: rect.bottom, id: node.id })
                  }}
                >
                  <MoreHorizontal size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={t('outline.more', {
            title: nodes.find((n) => n.id === menu.id)?.title ?? ''
          })}
          items={buildNodeMenu(t, menu.id)}
          onClose={closeMenu}
        />
      )}
    </>
  )
}
