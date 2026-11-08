import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import type { ResearchLinkKind } from '@shared/research'
import { buildOutline } from '@renderer/lib/outline'
import { useProjectStore } from '@renderer/store/project-store'
import { useResearchStore } from '@renderer/store/research-store'
import { useWorldStore } from '@renderer/store/world-store'
import { goToScene } from '@renderer/features/world/scene-link'

/** Liens d'un document vers des éléments du plan (scènes, chapitres) et des fiches du Monde. */
export function ResearchLinks({ itemId }: { itemId: number }): React.JSX.Element {
  const { t } = useTranslation()
  const links = useResearchStore((s) => s.links)
  const link = useResearchStore((s) => s.link)
  const unlink = useResearchStore((s) => s.unlink)
  const nodes = useProjectStore((s) => s.nodes)
  const entities = useWorldStore((s) => s.entities)
  const categories = useWorldStore((s) => s.categories)
  const openEntity = useWorldStore((s) => s.openEntity)
  const [adding, setAdding] = useState('')

  const mine = links.filter((l) => l.itemId === itemId)
  const has = (kind: ResearchLinkKind, id: number): boolean =>
    mine.some((l) => l.kind === kind && l.targetId === id)
  const outline = useMemo(() => buildOutline(nodes), [nodes])
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const entityById = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities])

  const free = outline.filter(({ node }) => !has('node', node.id))
  const freeEntities = entities.filter((e) => !e.trashed && !has('entity', e.id))

  return (
    <div className="research-links" data-testid="research-links">
      {mine.length === 0 && <p className="panel-empty">{t('research.links.none')}</p>}
      <ul className="research-links__list">
        {mine.map((l) => {
          const node = l.kind === 'node' ? nodeById.get(l.targetId) : undefined
          const entity = l.kind === 'entity' ? entityById.get(l.targetId) : undefined
          const name =
            l.kind === 'node'
              ? node?.title || t('outline.untitled')
              : (entity?.name ?? t('research.links.missing'))
          return (
            <li
              key={`${l.kind}-${l.targetId}`}
              className="research-links__row"
              data-testid="research-link"
            >
              <span className="research-links__kind">
                {l.kind === 'node'
                  ? t(`research.links.node.${node?.kind ?? 'scene'}`)
                  : t('research.links.entity')}
              </span>
              <button
                type="button"
                className="link-btn"
                disabled={l.kind === 'node' ? !node : !entity}
                onClick={() => {
                  if (l.kind === 'node') goToScene(l.targetId)
                  else openEntity(l.targetId)
                }}
              >
                {name}
              </button>
              <button
                type="button"
                className="tool-btn"
                aria-label={t('research.links.remove', { name })}
                title={t('research.links.remove', { name })}
                onClick={() => void unlink(itemId, l.kind, l.targetId)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      <select
        className="field__input"
        value={adding}
        aria-label={t('research.links.add')}
        data-testid="research-link-add"
        onChange={(e) => {
          const value = e.target.value
          setAdding('')
          const [kind, id] = value.split(':')
          if ((kind === 'node' || kind === 'entity') && id) void link(itemId, kind, Number(id))
        }}
      >
        <option value="">{t('research.links.add')}</option>
        {free.length > 0 && (
          <optgroup label={t('research.links.plan')}>
            {free.map(({ node, depth }) => (
              <option key={node.id} value={`node:${node.id}`}>
                {`${'  '.repeat(depth)}${node.title || t('outline.untitled')}`}
              </option>
            ))}
          </optgroup>
        )}
        {categories.map((category) => {
          const inCategory = freeEntities.filter((e) => e.categoryId === category.id)
          if (inCategory.length === 0) return null
          return (
            <optgroup key={category.id} label={category.name}>
              {inCategory.map((e) => (
                <option key={e.id} value={`entity:${e.id}`}>
                  {e.name}
                </option>
              ))}
            </optgroup>
          )
        })}
      </select>
    </div>
  )
}
