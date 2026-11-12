import { useTranslation } from 'react-i18next'
import { FileUp, Plus } from 'lucide-react'
import { OutlineTree } from './OutlineTree'
import { TrashPanel } from './TrashPanel'
import { useImportStore } from '@renderer/store/import-store'
import { useProjectStore } from '@renderer/store/project-store'
import './cartable.css'

/** Panneau de navigation du Cartable : ajout d'éléments, arborescence, corbeille. */
export function OutlinePanel(): React.JSX.Element {
  const { t } = useTranslation()
  const createNode = useProjectStore((s) => s.createNode)
  const startImport = useImportStore((s) => s.start)
  const choosing = useImportStore((s) => s.choosing)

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
        <button
          type="button"
          className="btn btn--ghost"
          disabled={choosing}
          onClick={() => void startImport()}
          title={t('import.open')}
          aria-label={t('import.open')}
          data-testid="import-open"
        >
          <FileUp size={16} aria-hidden="true" /> {t('outline.import')}
        </button>
      </div>
      <OutlineTree />
      <TrashPanel />
    </div>
  )
}
