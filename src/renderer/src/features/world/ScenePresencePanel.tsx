import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import type { SceneEntity } from '@shared/world'
import { api, unwrap } from '@renderer/lib/api'
import { useProjectStore } from '@renderer/store/project-store'
import { useWorldStore } from '@renderer/store/world-store'

/** Fiches du Monde présentes dans la scène sélectionnée (liens @, noms trouvés, présence indiquée). */
export function ScenePresencePanel({ nodeId }: { nodeId: number }): React.JSX.Element {
  const { t } = useTranslation()
  const entities = useWorldStore((s) => s.entities)
  const categories = useWorldStore((s) => s.categories)
  const openEntity = useWorldStore((s) => s.openEntity)
  const saveStatus = useProjectStore((s) => s.saveStatus)
  const editorRevision = useProjectStore((s) => s.editorRevision)
  const [loaded, setLoaded] = useState<{ id: number; items: SceneEntity[] } | null>(null)
  const [adding, setAdding] = useState('')

  // Relue au changement de scène et quand un enregistrement se termine (le texte a pu changer).
  const settled = saveStatus === 'saved' || saveStatus === 'idle'
  useEffect(() => {
    if (!settled) return
    let cancelled = false
    void api()
      .world.sceneEntities(nodeId)
      .then((result) => {
        if (!cancelled) setLoaded({ id: nodeId, items: unwrap(result) })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id: nodeId, items: [] })
      })
    return () => {
      cancelled = true
    }
  }, [nodeId, settled, editorRevision, entities])

  const items = loaded?.id === nodeId ? loaded.items : []
  const byId = new Map(entities.map((e) => [e.id, e]))
  const present = new Set(items.map((i) => i.entityId))
  const candidates = entities.filter((e) => !e.trashed && !present.has(e.id))

  const setPresence = async (entityId: number, value: boolean): Promise<void> => {
    try {
      const next = unwrap(await api().world.setPresence({ nodeId, entityId, present: value }))
      setLoaded({ id: nodeId, items: next })
    } catch {
      /* échec silencieux : la liste est relue au prochain enregistrement */
    }
  }

  return (
    <div className="presence" data-testid="scene-presence">
      {items.length === 0 && <p className="panel-empty">{t('world.presence.empty')}</p>}
      <ul className="presence__list">
        {items.map((item) => {
          const entity = byId.get(item.entityId)
          if (!entity) return null
          const category = categories.find((c) => c.id === entity.categoryId)
          return (
            <li key={item.entityId} className="presence__row" data-testid="presence-row">
              <span
                className="color-dot"
                style={{ background: category?.color ?? 'var(--color-border)' }}
                aria-hidden="true"
              />
              <button type="button" className="link-btn" onClick={() => openEntity(entity.id)}>
                {entity.name}
              </button>
              <span className="presence__counts">
                {[
                  item.linked > 0 && t('world.inspector.linked', { count: item.linked }),
                  item.found > 0 && t('world.inspector.found', { count: item.found }),
                  item.manual && t('world.inspector.manual')
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {item.manual && (
                <button
                  type="button"
                  className="tool-btn"
                  aria-label={t('world.presence.remove', { name: entity.name })}
                  onClick={() => void setPresence(item.entityId, false)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {candidates.length > 0 && (
        <select
          className="field__input"
          value={adding}
          aria-label={t('world.presence.add')}
          data-testid="presence-add"
          onChange={(e) => {
            const id = Number(e.target.value)
            setAdding('')
            if (id > 0) void setPresence(id, true)
          }}
        >
          <option value="">{t('world.presence.add')}</option>
          {categories.map((category) => {
            const inCategory = candidates.filter((e) => e.categoryId === category.id)
            if (inCategory.length === 0) return null
            return (
              <optgroup key={category.id} label={category.name}>
                {inCategory.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </optgroup>
            )
          })}
        </select>
      )}
    </div>
  )
}
