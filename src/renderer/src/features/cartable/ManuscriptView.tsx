import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil } from 'lucide-react'
import type { ManuscriptItem } from '@shared/project'
import { api, unwrap } from '@renderer/lib/api'
import { editorCssVars, editorThemeAttr } from '@renderer/lib/editor-settings'
import { flushAll } from '@renderer/lib/flush-registry'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useProjectStore } from '@renderer/store/project-store'
import { DocView } from './DocView'
import { openNode } from './node-actions'

/**
 * Manuscrit continu : tout le texte, dans l'ordre, en lecture. Chaque scène a un bouton
 * « Modifier » qui l'ouvre dans l'éditeur — l'écriture reste scène par scène, ce qui garantit
 * qu'un enregistrement ne peut jamais écraser une autre scène.
 */
export function ManuscriptView(): React.JSX.Element {
  const { t } = useTranslation()
  const settings = useEditorSettings()
  const revision = useProjectStore((s) => s.editorRevision)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const [items, setItems] = useState<ManuscriptItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const scrolled = useRef(false)

  useEffect(() => {
    let cancelled = false
    scrolled.current = false
    void (async () => {
      try {
        await flushAll()
        const data = unwrap(await api().nodes.manuscript())
        if (!cancelled) {
          setItems(data)
          setFailed(false)
        }
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [revision])

  // À l'ouverture, on se place sur l'élément sélectionné.
  useEffect(() => {
    if (!items || scrolled.current || selectedId === null) return
    scrolled.current = true
    document.getElementById(`ms-${selectedId}`)?.scrollIntoView?.({ block: 'start' })
  }, [items, selectedId])

  if (failed) {
    return (
      <div className="cartable-view__empty" role="alert">
        <p>{t('manuscript.failed')}</p>
      </div>
    )
  }
  if (!items) {
    return (
      <div className="cartable-view__empty">
        <p className="panel-empty">{t('editor.loading')}</p>
      </div>
    )
  }
  if (items.length === 0) {
    return (
      <div className="cartable-view__empty">
        <p className="panel-empty">{t('outline.empty')}</p>
      </div>
    )
  }

  return (
    <div
      className="manuscript"
      style={editorCssVars(settings)}
      data-indent={settings.paragraphIndent > 0}
      data-editor-theme={editorThemeAttr(settings)}
      data-testid="manuscript"
    >
      <div className="manuscript__column">
        {items.map((item) => (
          <section
            key={item.id}
            id={`ms-${item.id}`}
            className={`manuscript__item manuscript__item--${item.kind}`}
            data-testid={`ms-${item.id}`}
          >
            {item.kind === 'part' && (
              <h2 className="manuscript__part">{item.title || t('outline.untitled')}</h2>
            )}
            {item.kind === 'chapter' && (
              <h3 className="manuscript__chapter">{item.title || t('outline.untitled')}</h3>
            )}
            {item.kind === 'scene' && (
              <>
                <div className="manuscript__scene-head">
                  <span className="manuscript__scene-title">
                    {item.title || t('outline.untitled')}
                  </span>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    data-testid={`ms-edit-${item.id}`}
                    onClick={() => openNode(item.id)}
                  >
                    <Pencil size={13} aria-hidden="true" /> {t('manuscript.edit')}
                  </button>
                </div>
                {item.contentJson === '' ? (
                  <p className="manuscript__empty">{t('manuscript.emptyScene')}</p>
                ) : (
                  <DocView contentJson={item.contentJson} />
                )}
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
