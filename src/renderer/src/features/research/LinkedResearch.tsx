import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelRightOpen, X } from 'lucide-react'
import type { ResearchLinkKind } from '@shared/research'
import { useResearchStore } from '@renderer/store/research-store'
import { KIND_ICONS } from './kinds'
import { showInEditor } from './reference-actions'

/**
 * Documents de recherche liés à une scène ou à une fiche (inspecteurs du Cartable et du Monde).
 * Le titre ouvre le document dans la Recherche ; le bouton d'à-côté l'affiche près de l'éditeur.
 */
export function LinkedResearch({
  kind,
  targetId
}: {
  kind: ResearchLinkKind
  targetId: number
}): React.JSX.Element {
  const { t } = useTranslation()
  const items = useResearchStore((s) => s.items)
  const links = useResearchStore((s) => s.links)
  const link = useResearchStore((s) => s.link)
  const unlink = useResearchStore((s) => s.unlink)
  const openItem = useResearchStore((s) => s.openItem)
  const [adding, setAdding] = useState('')

  const linkedIds = new Set(
    links.filter((l) => l.kind === kind && l.targetId === targetId).map((l) => l.itemId)
  )
  const linked = items.filter((i) => !i.trashed && linkedIds.has(i.id))
  const candidates = items.filter((i) => !i.trashed && !linkedIds.has(i.id))

  return (
    <div className="linked-research" data-testid={`linked-research-${kind}`}>
      {linked.length === 0 && <p className="panel-empty">{t('research.linked.none')}</p>}
      <ul className="research-links__list">
        {linked.map((item) => {
          const Icon = KIND_ICONS[item.kind]
          const name = item.title || t('research.untitled')
          return (
            <li key={item.id} className="research-links__row" data-testid="linked-research-row">
              <Icon size={13} aria-hidden="true" />
              <button type="button" className="link-btn" onClick={() => openItem(item.id)}>
                {name}
              </button>
              <button
                type="button"
                className="tool-btn"
                aria-label={t('research.linked.pin', { name })}
                title={t('research.linked.pin', { name })}
                data-testid="linked-research-pin"
                onClick={() => showInEditor(item.id)}
              >
                <PanelRightOpen size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="tool-btn"
                aria-label={t('research.links.remove', { name })}
                title={t('research.links.remove', { name })}
                onClick={() => void unlink(item.id, kind, targetId)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      {candidates.length > 0 && (
        <select
          className="field__input"
          value={adding}
          aria-label={t('research.linked.add')}
          data-testid="linked-research-add"
          onChange={(e) => {
            const id = Number(e.target.value)
            setAdding('')
            if (id > 0) void link(id, kind, targetId)
          }}
        >
          <option value="">{t('research.linked.add')}</option>
          {candidates.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title || t('research.untitled')}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
