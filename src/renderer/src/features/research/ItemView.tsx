import { useTranslation } from 'react-i18next'
import { PanelRightOpen, Trash2 } from 'lucide-react'
import { isFileKind, RESEARCH_LIMITS, type ResearchItemSummary } from '@shared/research'
import { AutosavedField } from '@renderer/features/world/AutosavedField'
import { useReferenceStore } from '@renderer/store/reference-store'
import { useResearchStore } from '@renderer/store/research-store'
import { showInEditor } from './reference-actions'
import { KIND_ICONS } from './kinds'
import { ResearchViewer } from './ResearchViewer'
import { UrlField } from './UrlField'
import { useResearchDetail } from './use-research-data'

/** Texte d'un document (note, citation, extrait, notes) enregistré pendant la frappe. */
function BodyField({
  item,
  label,
  rows,
  testId
}: {
  item: ResearchItemSummary
  label: string
  rows: number
  testId: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const updateItem = useResearchStore((s) => s.updateItem)
  const detail = useResearchDetail(item.id, '')
  if (detail.state === 'loading') return <p className="panel-empty">{t('research.loading')}</p>
  if (detail.state === 'error') return <p className="panel-empty">{t(`errors.${detail.code}`)}</p>
  return (
    <AutosavedField
      scope={`research-body-${item.id}`}
      value={detail.value.body}
      label={label}
      multiline
      rows={rows}
      maxLength={RESEARCH_LIMITS.body}
      testId={testId}
      onSave={async (body) => {
        await updateItem(item.id, { body })
      }}
    />
  )
}

/** Document sélectionné : titre, contenu selon le type, notes. */
export function ItemView({ item }: { item: ResearchItemSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const updateItem = useResearchStore((s) => s.updateItem)
  const trashItem = useResearchStore((s) => s.trashItem)
  const titleFocusId = useResearchStore((s) => s.titleFocusId)
  const clearTitleFocus = useResearchStore((s) => s.clearTitleFocus)
  const referenceId = useReferenceStore((s) => (s.open ? s.itemId : null))
  const Icon = KIND_ICONS[item.kind]
  const fileKind = isFileKind(item.kind)

  return (
    <article
      className={`research-item${fileKind ? ' research-item--file' : ''}`}
      data-testid="research-item"
      data-kind={item.kind}
    >
      <header className="research-item__head">
        <div className="research-item__kind">
          <Icon size={15} aria-hidden="true" />
          <span>{t(`research.kind.${item.kind}`)}</span>
        </div>
        <div className="research-item__actions">
          <button
            type="button"
            className="btn"
            aria-pressed={referenceId === item.id}
            data-testid="research-pin"
            onClick={() => showInEditor(item.id)}
          >
            <PanelRightOpen size={14} aria-hidden="true" /> {t('research.pin')}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            data-testid="research-trash"
            onClick={() => void trashItem(item.id)}
          >
            <Trash2 size={14} aria-hidden="true" /> {t('research.trash.move')}
          </button>
        </div>
      </header>

      <div className="research-item__title">
        <AutosavedField
          scope={`research-title-${item.id}`}
          value={item.title}
          label={t('research.fields.title')}
          maxLength={RESEARCH_LIMITS.title}
          placeholder={t('research.untitled')}
          autoSelect={titleFocusId === item.id}
          onAutoSelected={clearTitleFocus}
          testId="research-title"
          onSave={async (title) => {
            await updateItem(item.id, { title })
          }}
        />
      </div>

      {item.kind === 'note' && (
        <BodyField item={item} label={t('research.fields.note')} rows={18} testId="research-body" />
      )}

      {item.kind === 'quote' && (
        <>
          <BodyField
            item={item}
            label={t('research.fields.quote')}
            rows={8}
            testId="research-body"
          />
          <AutosavedField
            scope={`research-source-${item.id}`}
            value={item.source}
            label={t('research.fields.source')}
            maxLength={RESEARCH_LIMITS.source}
            placeholder={t('research.fields.sourcePlaceholder')}
            testId="research-source"
            onSave={async (source) => {
              await updateItem(item.id, { source })
            }}
          />
          <UrlField itemId={item.id} value={item.url} />
        </>
      )}

      {item.kind === 'url' && (
        <>
          <UrlField itemId={item.id} value={item.url} />
          <BodyField
            item={item}
            label={t('research.fields.excerpt')}
            rows={12}
            testId="research-body"
          />
        </>
      )}

      {fileKind && (
        <>
          <AutosavedField
            scope={`research-caption-${item.id}`}
            value={item.caption}
            label={t(
              item.kind === 'image' ? 'research.fields.caption' : 'research.fields.description'
            )}
            maxLength={RESEARCH_LIMITS.caption}
            testId="research-caption"
            onSave={async (caption) => {
              await updateItem(item.id, { caption })
            }}
          />
          <div className="research-item__viewer" data-testid="research-viewer">
            <ResearchViewer item={item} />
          </div>
          <details className="research-item__notes">
            <summary>{t('research.fields.fileNotes')}</summary>
            <BodyField
              item={item}
              label={t('research.fields.fileNotes')}
              rows={6}
              testId="research-body"
            />
          </details>
        </>
      )}
    </article>
  )
}
