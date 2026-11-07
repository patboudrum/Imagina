import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { OutlineTree } from './OutlineTree'
import { TrashPanel } from './TrashPanel'
import { useProjectStore } from '@renderer/store/project-store'
import './cartable.css'

/** Panneau de navigation du Cartable : ajout d'éléments, arborescence, corbeille. */
export function OutlinePanel(): React.JSX.Element {
  const { t } = useTranslation()
  const createNode = useProjectStore((s) => s.createNode)

  return (
    <div className="outline">
      <div className="outline__actions">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => void createNode('part')}
          data-testid="add-part"
        >
          <Plus size={16} aria-hidden="true" /> {t('outline.addPart')}
        </button>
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
      <OutlineTree />
      <TrashPanel />
    </div>
  )
}
