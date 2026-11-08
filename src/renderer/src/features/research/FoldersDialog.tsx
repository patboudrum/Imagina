import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'
import { RESEARCH_LIMITS, type ResearchFolder } from '@shared/research'
import { useResearchStore } from '@renderer/store/research-store'

/** Une ligne de la liste : renommage à la sortie du champ ou à Entrée. */
function FolderRow({ folder }: { folder: ResearchFolder }): React.JSX.Element {
  const { t } = useTranslation()
  const renameFolder = useResearchStore((s) => s.renameFolder)
  const deleteFolder = useResearchStore((s) => s.deleteFolder)
  const count = useResearchStore(
    (s) => s.items.filter((i) => !i.trashed && i.folderId === folder.id).length
  )
  const [name, setName] = useState(folder.name)

  const commit = async (): Promise<void> => {
    const clean = name.trim()
    if (clean === '' || clean === folder.name) {
      setName(folder.name)
      return
    }
    if (!(await renameFolder(folder.id, clean))) setName(folder.name)
  }

  return (
    <li className="research-folders__row">
      <input
        className="field__input"
        value={name}
        maxLength={RESEARCH_LIMITS.folderName}
        aria-label={t('research.folders.rename', { name: folder.name })}
        data-testid={`research-folder-name-${folder.id}`}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void commit()
          }
        }}
      />
      <span className="research-folders__count">{count}</span>
      <button
        type="button"
        className="tool-btn"
        aria-label={t('research.folders.delete', { name: folder.name })}
        title={t('research.folders.delete', { name: folder.name })}
        data-testid={`research-folder-delete-${folder.id}`}
        onClick={() => void deleteFolder(folder.id)}
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </li>
  )
}

/** Gestion des dossiers : créer, renommer, supprimer (les documents d'un dossier supprimé sont conservés). */
export function FoldersDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  const folders = useResearchStore((s) => s.folders)
  const createFolder = useResearchStore((s) => s.createFolder)
  const [name, setName] = useState('')

  const add = async (): Promise<void> => {
    const clean = name.trim()
    if (clean === '') return
    if (await createFolder(clean)) setName('')
  }

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folders-title"
        data-testid="folders-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id="folders-title" className="modal__title">
          {t('research.folders.title')}
        </h2>
        <p className="modal__hint">{t('research.folders.hint')}</p>

        {folders.length === 0 ? (
          <p className="panel-empty">{t('research.folders.empty')}</p>
        ) : (
          <ul className="research-folders">
            {folders.map((folder) => (
              <FolderRow key={folder.id} folder={folder} />
            ))}
          </ul>
        )}

        <form
          className="research-folders__new"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input
            className="field__input"
            value={name}
            maxLength={RESEARCH_LIMITS.folderName}
            placeholder={t('research.folders.newPlaceholder')}
            aria-label={t('research.folders.newPlaceholder')}
            data-testid="research-folder-new"
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn--primary"
            disabled={name.trim() === ''}
            data-testid="research-folder-add"
          >
            {t('common.add')}
          </button>
        </form>

        <div className="modal__actions">
          <button type="button" className="btn" onClick={onClose} data-testid="folders-done">
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  )
}
