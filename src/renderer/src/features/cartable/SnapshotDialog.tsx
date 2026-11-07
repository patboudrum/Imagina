import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { diffParagraphs, docToParagraphs, summarizeDiff } from '@shared/text-diff'
import type { SnapshotInfo } from '@shared/project'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { formatDateTime } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { DiffView } from './DiffView'

interface Props {
  nodeId: number
  snapshot: SnapshotInfo
  title: string
  onClose: () => void
}

/**
 * Compare un instantané au texte actuel de la scène (ajouts en vert, retraits en rouge) et
 * permet de le restaurer. Restaurer garde le texte actuel dans un nouvel instantané.
 */
export function SnapshotDialog({ nodeId, snapshot, title, onClose }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const restoreSnapshot = useProjectStore((s) => s.restoreSnapshot)
  const [texts, setTexts] = useState<{ snapshot: string[]; current: string[] } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        await flushAll()
        const [snap, current] = await Promise.all([
          api().snapshots.get(snapshot.id),
          api().nodes.get(nodeId)
        ])
        if (cancelled) return
        setTexts({
          snapshot: docToParagraphs(unwrap(snap).contentJson),
          current: docToParagraphs(unwrap(current).contentJson)
        })
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [nodeId, snapshot.id])

  // Lecture : de l'instantané (avant) vers le texte actuel (après).
  const diff = useMemo(() => (texts ? diffParagraphs(texts.snapshot, texts.current) : []), [texts])
  const summary = summarizeDiff(diff)
  const identical = texts !== null && summary.added === 0 && summary.removed === 0

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <div
        className="modal modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="snapshot-title"
        data-testid="snapshot-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id="snapshot-title" className="modal__title">
          {title}
        </h2>
        <p className="modal__hint">
          {formatDateTime(snapshot.createdAt)} · {t('snapshots.legend')}
        </p>

        {failed && (
          <p className="field__error" role="alert">
            {t('snapshots.failed')}
          </p>
        )}
        {texts === null && !failed && <p className="panel-empty">{t('editor.loading')}</p>}
        {texts !== null && (
          <>
            <p className="snapshot-summary" data-testid="snapshot-summary">
              {identical
                ? t('snapshots.identical')
                : t('snapshots.summary', { added: summary.added, removed: summary.removed })}
            </p>
            <DiffView diff={diff} />
          </>
        )}

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.close')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={texts === null || identical}
            data-testid="snapshot-restore"
            onClick={() => {
              void restoreSnapshot(snapshot.id).then((restored) => {
                if (restored) onClose()
              })
            }}
          >
            {t('snapshots.restore')}
          </button>
        </div>
      </div>
    </div>
  )
}
