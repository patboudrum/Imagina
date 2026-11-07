import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, GitCompare, Trash2 } from 'lucide-react'
import { LIMITS } from '@shared/validation'
import type { SnapshotInfo } from '@shared/project'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { formatDateTime, formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { SnapshotDialog } from './SnapshotDialog'

/** Instantanés de la scène sélectionnée : prendre, comparer, restaurer, supprimer. */
export function SnapshotsPanel(): React.JSX.Element | null {
  const { t } = useTranslation()
  const nodeId = useProjectStore((s) => s.selectedNodeId)
  const revision = useProjectStore((s) => s.editorRevision)
  const showNotice = useProjectStore((s) => s.showNotice)
  const [loaded, setLoaded] = useState<{ nodeId: number; list: SnapshotInfo[] } | null>(null)
  const [label, setLabel] = useState('')
  const [compare, setCompare] = useState<SnapshotInfo | null>(null)
  const [removing, setRemoving] = useState<SnapshotInfo | null>(null)
  const [failed, setFailed] = useState(false)

  const [tick, setTick] = useState(0)
  const refresh = useCallback((): void => setTick((n) => n + 1), [])

  useEffect(() => {
    if (nodeId === null) return
    let cancelled = false
    void api()
      .snapshots.list(nodeId)
      .then((result) => {
        if (cancelled) return
        setLoaded({ nodeId, list: unwrap(result) })
        setFailed(false)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [nodeId, revision, tick])

  if (nodeId === null) return null
  const list = loaded?.nodeId === nodeId ? loaded.list : []

  const take = async (): Promise<void> => {
    try {
      // Le texte en attente d'enregistrement fait partie de l'instantané.
      await flushAll()
      unwrap(await api().snapshots.create(nodeId, label.trim()))
      setLabel('')
      showNotice('notices.snapshotCreated')
      refresh()
    } catch {
      setFailed(true)
    }
  }

  const reasonLabel = (s: SnapshotInfo): string =>
    s.label !== '' ? s.label : t(`snapshots.reason.${s.reason}`)

  return (
    <div className="snapshots" data-testid="snapshots-panel">
      <div className="snapshots__new">
        <input
          className="field__input"
          value={label}
          maxLength={LIMITS.snapshotLabel}
          placeholder={t('snapshots.labelPlaceholder')}
          aria-label={t('snapshots.labelPlaceholder')}
          data-testid="snapshot-label"
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void take()
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={() => void take()}
          data-testid="snapshot-take"
        >
          <Camera size={14} aria-hidden="true" /> {t('snapshots.take')}
        </button>
      </div>

      {failed && (
        <p className="field__error" role="alert">
          {t('snapshots.failed')}
        </p>
      )}
      {list.length === 0 && !failed ? (
        <p className="panel-empty">{t('snapshots.empty')}</p>
      ) : (
        <ul className="snapshots__list" data-testid="snapshots-list">
          {list.map((s) => (
            <li key={s.id} className="snapshots__item" data-testid={`snapshot-${s.id}`}>
              <div className="snapshots__text">
                <span className="snapshots__label">{reasonLabel(s)}</span>
                <span className="snapshots__meta">
                  {formatDateTime(s.createdAt)} ·{' '}
                  {t('status.words', { count: s.wordCount, formatted: formatNumber(s.wordCount) })}
                </span>
              </div>
              <button
                type="button"
                className="tool-btn"
                title={t('snapshots.compare')}
                aria-label={`${t('snapshots.compare')} : ${reasonLabel(s)}`}
                data-testid={`snapshot-compare-${s.id}`}
                onClick={() => setCompare(s)}
              >
                <GitCompare size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="tool-btn"
                title={t('snapshots.delete')}
                aria-label={`${t('snapshots.delete')} : ${reasonLabel(s)}`}
                onClick={() => setRemoving(s)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {compare && (
        <SnapshotDialog
          nodeId={nodeId}
          snapshot={compare}
          title={reasonLabel(compare)}
          onClose={() => {
            setCompare(null)
            refresh()
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          danger
          title={t('snapshots.deleteTitle')}
          text={t('snapshots.deleteText', { title: reasonLabel(removing) })}
          confirmLabel={t('snapshots.delete')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const target = removing
            setRemoving(null)
            void api()
              .snapshots.remove(target.id)
              .then(() => {
                showNotice('notices.snapshotDeleted')
                refresh()
              })
              .catch(() => setFailed(true))
          }}
        />
      )}
    </div>
  )
}
