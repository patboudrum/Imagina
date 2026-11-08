import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Occurrence } from '@shared/world'
import { api, unwrap } from '@renderer/lib/api'
import { useWorldStore } from '@renderer/store/world-store'
import { LinkedResearch } from '@renderer/features/research/LinkedResearch'
import { goToScene } from './scene-link'

/** Inspecteur du Monde : où apparaît la fiche sélectionnée (liens @ et occurrences du nom). */
export function EntityInspector(): React.JSX.Element {
  const { t } = useTranslation()
  const selectedId = useWorldStore((s) => s.selectedId)
  const entity = useWorldStore((s) => s.entities.find((e) => e.id === s.selectedId))
  const [loaded, setLoaded] = useState<{ id: number; items: Occurrence[] } | null>(null)

  // Relues à chaque sélection, et quand le nombre de scènes de la fiche change.
  const scenes = entity?.scenes
  const updatedAt = entity?.updatedAt
  useEffect(() => {
    if (selectedId === null) return
    let cancelled = false
    void api()
      .world.occurrences(selectedId)
      .then((result) => {
        if (!cancelled) setLoaded({ id: selectedId, items: unwrap(result) })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id: selectedId, items: [] })
      })
    return () => {
      cancelled = true
    }
  }, [selectedId, scenes, updatedAt])

  if (!entity) return <p className="panel-empty">{t('world.inspector.none')}</p>
  const items = loaded?.id === entity.id ? loaded.items : null

  return (
    <div className="inspector-sections">
      <details open className="inspector-section">
        <summary className="panel-title">{t('world.inspector.appearances')}</summary>
        <div data-testid="world-occurrences">
          {items === null && <p className="panel-empty">{t('world.loading')}</p>}
          {items?.length === 0 && (
            <p className="panel-empty">
              {entity.trashed ? t('world.inspector.inTrash') : t('world.inspector.noneYet')}
            </p>
          )}
          {items && items.length > 0 && (
            <>
              <p className="field__hint">{t('world.inspector.total', { count: items.length })}</p>
              <ul className="occurrences">
                {items.map((item) => (
                  <li key={item.nodeId}>
                    <button
                      type="button"
                      className="occurrence"
                      data-testid="world-occurrence"
                      onClick={() => goToScene(item.nodeId)}
                    >
                      <span className="occurrence__title">
                        {item.title || t('outline.untitled')}
                      </span>
                      {item.path && <span className="occurrence__path">{item.path}</span>}
                      <span className="occurrence__counts">
                        {[
                          item.linked > 0 && t('world.inspector.linked', { count: item.linked }),
                          item.found > 0 && t('world.inspector.found', { count: item.found }),
                          item.manual && t('world.inspector.manual')
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </details>
      {!entity.trashed && (
        <details open className="inspector-section">
          <summary className="panel-title">{t('research.linked.title')}</summary>
          <LinkedResearch key={entity.id} kind="entity" targetId={entity.id} />
        </details>
      )}
    </div>
  )
}
