import { useTranslation } from 'react-i18next'
import { formatFileSize, isFileKind } from '@shared/research'
import { formatDateTime } from '@renderer/lib/format'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useResearchStore } from '@renderer/store/research-store'
import { ResearchLinks } from './ResearchLinks'
import { RevealButton } from './ResearchViewer'

/** Inspecteur de la Recherche : dossier, étiquettes, liens, fichier, dates. */
export function ResearchInspector(): React.JSX.Element {
  const { t } = useTranslation()
  const item = useResearchStore((s) => s.items.find((i) => i.id === s.selectedId && !i.trashed))
  const folders = useResearchStore((s) => s.folders)
  const updateItem = useResearchStore((s) => s.updateItem)
  const setTags = useResearchStore((s) => s.setTags)
  const tags = useProjectStore((s) => s.tags)
  const setTagManagerOpen = useCartableStore((s) => s.setTagManagerOpen)

  if (!item) return <p className="panel-empty">{t('research.inspector.none')}</p>

  const toggleTag = (tagId: number): void => {
    void setTags(
      item.id,
      item.tagIds.includes(tagId)
        ? item.tagIds.filter((id) => id !== tagId)
        : [...item.tagIds, tagId]
    )
  }

  return (
    <div className="inspector-sections">
      <details open className="inspector-section">
        <summary className="panel-title">{t('research.inspector.organize')}</summary>
        <div className="field">
          <label className="field__label" htmlFor="research-folder">
            {t('research.inspector.folder')}
          </label>
          <select
            id="research-folder"
            className="field__input"
            value={item.folderId ?? ''}
            data-testid="research-folder-select"
            onChange={(e) =>
              void updateItem(item.id, {
                folderId: e.target.value === '' ? null : Number(e.target.value)
              }).catch(() => undefined)
            }
          >
            <option value="">{t('research.folders.none')}</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <div className="field__head">
            <span className="field__label" id="research-tags-label">
              {t('inspector.tags')}
            </span>
            <button
              type="button"
              className="link-btn"
              data-testid="research-manage-tags"
              onClick={() => setTagManagerOpen(true)}
            >
              {t('common.manage')}
            </button>
          </div>
          {tags.length === 0 ? (
            <p className="panel-empty">{t('inspector.noTags')}</p>
          ) : (
            <div className="chips" role="group" aria-labelledby="research-tags-label">
              {tags.map((tag) => {
                const on = item.tagIds.includes(tag.id)
                return (
                  <button
                    key={tag.id}
                    type="button"
                    className={`chip${on ? ' chip--on' : ''}`}
                    aria-pressed={on}
                    data-testid={`research-tag-${tag.id}`}
                    onClick={() => toggleTag(tag.id)}
                  >
                    <span className="color-dot" style={{ background: tag.color }} />
                    {tag.name}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </details>

      <details open className="inspector-section">
        <summary className="panel-title">{t('research.links.title')}</summary>
        <ResearchLinks key={item.id} itemId={item.id} />
      </details>

      {isFileKind(item.kind) && (
        <details open className="inspector-section">
          <summary className="panel-title">{t('research.file.title')}</summary>
          <dl className="research-facts">
            <dt>{t('research.file.name')}</dt>
            <dd data-testid="research-file-name">{item.fileName}</dd>
            <dt>{t('research.file.size')}</dt>
            <dd>{formatFileSize(item.fileSize)}</dd>
          </dl>
          <RevealButton id={item.id} />
        </details>
      )}

      <details className="inspector-section">
        <summary className="panel-title">{t('research.inspector.dates')}</summary>
        <dl className="research-facts">
          <dt>{t('research.inspector.created')}</dt>
          <dd>{formatDateTime(item.createdAt)}</dd>
          <dt>{t('research.inspector.updated')}</dt>
          <dd>{formatDateTime(item.updatedAt)}</dd>
        </dl>
      </details>
    </div>
  )
}
