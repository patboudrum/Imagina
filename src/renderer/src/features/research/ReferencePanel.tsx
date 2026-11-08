import { useTranslation } from 'react-i18next'
import { ExternalLink, PanelRight, X } from 'lucide-react'
import { hostOf, isFileKind, type ResearchItemSummary } from '@shared/research'
import { api } from '@renderer/lib/api'
import { useProjectStore } from '@renderer/store/project-store'
import { useReferenceStore } from '@renderer/store/reference-store'
import { useResearchStore } from '@renderer/store/research-store'
import { useUiStore } from '@renderer/store/ui-store'
import { KIND_ICONS } from './kinds'
import { ResearchViewer } from './ResearchViewer'
import { useResearchDetail } from './use-research-data'
import './research.css'

function ReferenceText({ item }: { item: ResearchItemSummary }): React.JSX.Element | null {
  const { t } = useTranslation()
  const detail = useResearchDetail(item.id, item.updatedAt)
  if (detail.state === 'loading') return <p className="panel-empty">{t('research.loading')}</p>
  if (detail.state === 'error') return <p className="panel-empty">{t(`errors.${detail.code}`)}</p>
  if (detail.value.body === '') {
    return item.kind === 'note' ? (
      <p className="panel-empty">{t('research.reference.emptyNote')}</p>
    ) : null
  }
  return (
    <p
      className="research-prose research-plain research-reference__text"
      data-testid="reference-text"
    >
      {detail.value.body}
    </p>
  )
}

/** Contenu en lecture seule d'un document, adapté à un panneau étroit. */
function ReferenceContent({ item }: { item: ResearchItemSummary }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className="research-reference__content"
      data-testid="reference-content"
      data-kind={item.kind}
    >
      {item.kind === 'quote' && (
        <>
          <blockquote className="research-reference__quote">
            <ReferenceText item={item} />
          </blockquote>
          {item.source && <p className="field__hint">— {item.source}</p>}
        </>
      )}
      {item.kind === 'note' && <ReferenceText item={item} />}
      {item.kind === 'url' && (
        <>
          {item.url ? (
            <p className="research-reference__url">
              <button
                type="button"
                className="link-btn"
                onClick={() => void api().research.openUrl(item.id)}
              >
                <ExternalLink size={13} aria-hidden="true" /> {hostOf(item.url) || item.url}
              </button>
            </p>
          ) : (
            <p className="panel-empty">{t('research.reference.noUrl')}</p>
          )}
          <ReferenceText item={item} />
        </>
      )}
      {isFileKind(item.kind) && (
        <>
          {item.caption && <p className="field__hint">{item.caption}</p>}
          <ResearchViewer item={item} />
        </>
      )}
    </div>
  )
}

/** Panneau de référence : un document de recherche à côté de la scène en cours d'écriture. */
export function ReferencePanel(): React.JSX.Element {
  const { t } = useTranslation()
  const itemId = useReferenceStore((s) => s.itemId)
  const pin = useReferenceStore((s) => s.pin)
  const setOpen = useReferenceStore((s) => s.setOpen)
  const items = useResearchStore((s) => s.items)
  const links = useResearchStore((s) => s.links)
  const openItem = useResearchStore((s) => s.openItem)
  const sceneId = useProjectStore((s) => s.selectedNodeId)

  const active = items.filter((i) => !i.trashed)
  const item = active.find((i) => i.id === itemId)
  const linkedIds = new Set(
    links.filter((l) => l.kind === 'node' && l.targetId === sceneId).map((l) => l.itemId)
  )
  const linked = active.filter((i) => linkedIds.has(i.id))
  const others = active.filter((i) => !linkedIds.has(i.id))
  const Icon = item ? KIND_ICONS[item.kind] : PanelRight

  const option = (i: ResearchItemSummary): React.JSX.Element => (
    <option key={i.id} value={i.id}>
      {i.title || t('research.untitled')}
    </option>
  )

  return (
    <aside
      className="research-reference"
      aria-label={t('research.reference.title')}
      data-testid="reference-panel"
    >
      <header className="research-reference__head">
        <Icon size={15} aria-hidden="true" />
        <select
          className="field__input"
          value={item?.id ?? ''}
          aria-label={t('research.reference.pick')}
          data-testid="reference-select"
          onChange={(e) => {
            const id = Number(e.target.value)
            if (id > 0) pin(id)
          }}
        >
          <option value="">{t('research.reference.pick')}</option>
          {linked.length > 0 && (
            <optgroup label={t('research.reference.linked')}>{linked.map(option)}</optgroup>
          )}
          {others.length > 0 && (
            <optgroup
              label={
                linked.length > 0 ? t('research.reference.others') : t('research.reference.all')
              }
            >
              {others.map(option)}
            </optgroup>
          )}
        </select>
        {item && (
          <button
            type="button"
            className="tool-btn"
            aria-label={t('research.reference.openInResearch')}
            title={t('research.reference.openInResearch')}
            data-testid="reference-open-research"
            onClick={() => {
              openItem(item.id)
              useUiStore.getState().setSection('recherche')
            }}
          >
            <ExternalLink size={14} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.reference.close')}
          title={t('research.reference.close')}
          data-testid="reference-close"
          onClick={() => setOpen(false)}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <div className="research-reference__body">
        {item ? (
          <ReferenceContent key={item.id} item={item} />
        ) : (
          <p className="panel-empty" data-testid="reference-empty">
            {active.length === 0
              ? t('research.reference.noDocuments')
              : t('research.reference.choose')}
          </p>
        )}
      </div>
    </aside>
  )
}
