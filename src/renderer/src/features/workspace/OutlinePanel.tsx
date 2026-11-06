import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, FileText, Plus } from 'lucide-react'
import { buildOutline } from '@renderer/lib/outline'
import { formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'

/**
 * Plan provisoire du Cartable (phase 2) : liste hiérarchique et ajout de chapitres/scènes.
 * L'arborescence complète (glisser-déposer, statuts, corbeille…) arrive en phase 4.
 */
export function OutlinePanel(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const selectNode = useProjectStore((s) => s.selectNode)
  const createNode = useProjectStore((s) => s.createNode)
  const items = useMemo(() => buildOutline(nodes), [nodes])

  return (
    <div className="outline">
      <div className="outline__actions">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => void createNode('chapter')}
          data-testid="add-chapter"
        >
          <Plus size={16} aria-hidden="true" /> {t('outline.addChapter')}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => void createNode('scene')}
          data-testid="add-scene"
        >
          <Plus size={16} aria-hidden="true" /> {t('outline.addScene')}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="panel-empty">{t('outline.empty')}</p>
      ) : (
        <ul className="outline__list" data-testid="outline-list">
          {items.map(({ node, depth }) => {
            const Icon = node.kind === 'scene' ? FileText : BookOpen
            const active = node.id === selectedId
            return (
              <li key={node.id}>
                <button
                  type="button"
                  className={`outline__item${active ? ' outline__item--active' : ''}`}
                  style={{ paddingLeft: `calc(var(--space-2) + ${depth} * var(--space-4))` }}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => selectNode(node.id)}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span className="outline__title">{node.title || t('outline.untitled')}</span>
                  <span className="outline__words">{formatNumber(node.wordCount)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
