import { useTranslation } from 'react-i18next'
import { Link2, Search as SearchIcon, StickyNote, Upload, X } from 'lucide-react'
import { LabelManagers } from '@renderer/features/cartable/LabelManagers'
import { useResearchStore } from '@renderer/store/research-store'
import { FoldersDialog } from './FoldersDialog'
import { ItemView } from './ItemView'
import { useFileDrop } from './use-file-drop'
import './research.css'

function ImportReportBanner(): React.JSX.Element | null {
  const { t } = useTranslation()
  const report = useResearchStore((s) => s.importReport)
  const importing = useResearchStore((s) => s.importing)
  const dismiss = useResearchStore((s) => s.dismissReport)
  if (importing) {
    return (
      <div className="banner banner--info" role="status" data-testid="import-progress">
        <span>{t('research.import.progress')}</span>
      </div>
    )
  }
  if (!report) return null
  return (
    <div
      className={`banner ${report.failed > 0 ? 'banner--warning' : 'banner--info'}`}
      role="status"
      data-testid="import-report"
    >
      <span>
        {t('research.import.imported', { count: report.imported })}
        {report.failed > 0 && ` ${t('research.import.failed', { count: report.failed })}`}
      </span>
      <button
        type="button"
        className="banner__close"
        onClick={dismiss}
        aria-label={t('common.close')}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

/** Zone centrale de la Recherche : le document sélectionné, ou un accueil qui propose d'en ajouter. */
export function ResearchStage(): React.JSX.Element {
  const { t } = useTranslation()
  const loaded = useResearchStore((s) => s.loaded)
  const items = useResearchStore((s) => s.items)
  const selectedId = useResearchStore((s) => s.selectedId)
  const foldersDialog = useResearchStore((s) => s.foldersDialog)
  const setFoldersDialog = useResearchStore((s) => s.setFoldersDialog)
  const createItem = useResearchStore((s) => s.createItem)
  const chooseFiles = useResearchStore((s) => s.chooseFiles)
  const importFiles = useResearchStore((s) => s.importFiles)
  const restoreItem = useResearchStore((s) => s.restoreItem)
  const drop = useFileDrop((files) => void importFiles(files))
  const selected = items.find((i) => i.id === selectedId)
  const hasActive = items.some((i) => !i.trashed)

  return (
    <>
      <div className="research-stage" data-testid="research-stage" {...drop.props}>
        {drop.dragging && (
          <div className="research-drop" data-testid="research-drop" aria-hidden="true">
            <Upload size={32} />
            <p>{t('research.drop')}</p>
          </div>
        )}
        <ImportReportBanner />
        {!loaded ? (
          <p className="panel-empty">{t('research.loading')}</p>
        ) : selected && !selected.trashed ? (
          <ItemView key={selected.id} item={selected} />
        ) : selected?.trashed ? (
          <div className="empty-state" data-testid="research-trashed-notice">
            <h2 className="empty-state__title">
              {t('research.trash.selectedTitle', {
                name: selected.title || t('research.untitled')
              })}
            </h2>
            <p className="empty-state__text">{t('research.trash.selectedText')}</p>
            <div className="empty-state__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void restoreItem(selected.id)}
              >
                {t('research.trash.restoreAction')}
              </button>
            </div>
          </div>
        ) : (
          <div className="empty-state" data-testid="research-empty">
            <SearchIcon size={44} strokeWidth={1.25} aria-hidden="true" />
            <h2 className="empty-state__title">
              {hasActive ? t('research.empty.pickTitle') : t('sections.recherche.emptyTitle')}
            </h2>
            <p className="empty-state__text">
              {hasActive ? t('research.empty.pickText') : t('research.empty.text')}
            </p>
            <div className="empty-state__actions">
              <button
                type="button"
                className="btn btn--primary"
                data-testid="research-quick-note"
                onClick={() => void createItem('note', t('research.newTitle.note'))}
              >
                <StickyNote size={14} aria-hidden="true" /> {t('research.empty.newNote')}
              </button>
              <button
                type="button"
                className="btn"
                data-testid="research-quick-url"
                onClick={() => void createItem('url', t('research.newTitle.url'))}
              >
                <Link2 size={14} aria-hidden="true" /> {t('research.empty.newUrl')}
              </button>
              <button
                type="button"
                className="btn"
                data-testid="research-quick-import"
                onClick={() => void chooseFiles()}
              >
                <Upload size={14} aria-hidden="true" /> {t('research.empty.import')}
              </button>
            </div>
          </div>
        )}
      </div>
      {foldersDialog && <FoldersDialog onClose={() => setFoldersDialog(false)} />}
      <LabelManagers />
    </>
  )
}
