import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  Layers,
  RotateCcw,
  Trash2
} from 'lucide-react'
import type { NodeKind, NodeSummary } from '@shared/project'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { countDescendants, trashRoots } from '@renderer/lib/outline'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'

const ICONS: Record<NodeKind, typeof FileText> = {
  part: Layers,
  chapter: BookOpen,
  scene: FileText
}

type Pending = { kind: 'purge'; node: NodeSummary } | { kind: 'empty' } | null

/**
 * Corbeille : les éléments supprimés restent récupérables (avec ce qu'ils contiennent) jusqu'à
 * leur suppression définitive, qui demande confirmation et fait une sauvegarde juste avant.
 */
export function TrashPanel(): React.JSX.Element | null {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const restoreNode = useProjectStore((s) => s.restoreNode)
  const purgeNode = useProjectStore((s) => s.purgeNode)
  const emptyTrash = useProjectStore((s) => s.emptyTrash)
  const open = useCartableStore((s) => s.trashOpen)
  const setOpen = useCartableStore((s) => s.setTrashOpen)
  const [pending, setPending] = useState<Pending>(null)

  const roots = useMemo(() => trashRoots(nodes), [nodes])
  const treeNodes = useMemo(
    () => nodes.map((n) => ({ ...n, trashed: false })),
    // Pour compter le contenu d'un élément supprimé, on regarde sa sous-arborescence entière.
    [nodes]
  )
  if (roots.length === 0 && !open) return null

  return (
    <section className="trash" aria-label={t('trash.title')} data-testid="trash-panel">
      <button
        type="button"
        className="trash__toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="trash-toggle"
      >
        {open ? (
          <ChevronDown size={14} aria-hidden="true" />
        ) : (
          <ChevronRight size={14} aria-hidden="true" />
        )}
        <Trash2 size={14} aria-hidden="true" />
        <span>{t('trash.count', { count: roots.length })}</span>
      </button>

      {open && (
        <>
          {roots.length === 0 ? (
            <p className="panel-empty">{t('trash.empty')}</p>
          ) : (
            <ul className="trash__list">
              {roots.map((node) => {
                const Icon = ICONS[node.kind]
                const inside = countDescendants(treeNodes, node.id)
                return (
                  <li key={node.id} className="trash__item" data-testid={`trash-item-${node.id}`}>
                    <Icon size={14} aria-hidden="true" />
                    <span className="trash__title">
                      {node.title || t('outline.untitled')}
                      {inside > 0 && (
                        <span className="trash__meta">
                          {' '}
                          · {t('trash.items', { count: inside })}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="tool-btn"
                      title={t('trash.restore')}
                      aria-label={`${t('trash.restore')} : ${node.title}`}
                      data-testid={`trash-restore-${node.id}`}
                      onClick={() => void restoreNode(node.id)}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      title={t('trash.purge')}
                      aria-label={`${t('trash.purge')} : ${node.title}`}
                      data-testid={`trash-purge-${node.id}`}
                      onClick={() => setPending({ kind: 'purge', node })}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {roots.length > 0 && (
            <button
              type="button"
              className="btn btn--ghost trash__empty"
              onClick={() => setPending({ kind: 'empty' })}
              data-testid="trash-empty"
            >
              {t('trash.emptyAll')}
            </button>
          )}
        </>
      )}

      {pending?.kind === 'purge' && (
        <ConfirmDialog
          danger
          title={t('trash.purgeTitle')}
          text={t('trash.purgeText', { title: pending.node.title || t('outline.untitled') })}
          confirmLabel={t('trash.purge')}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const id = pending.node.id
            setPending(null)
            void purgeNode(id)
          }}
        />
      )}
      {pending?.kind === 'empty' && (
        <ConfirmDialog
          danger
          title={t('trash.emptyTitle')}
          text={t('trash.emptyText')}
          confirmLabel={t('trash.emptyAll')}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            setPending(null)
            void emptyTrash()
          }}
        />
      )}
    </section>
  )
}
