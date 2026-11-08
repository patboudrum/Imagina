import { useTranslation } from 'react-i18next'
import { Undo2 } from 'lucide-react'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { formatDateTime } from '@renderer/lib/format'
import { replaceCount, useSearchStore } from '@renderer/store/search-store'

/** Zone « Remplacer » : texte de remplacement, confirmation, annulation des remplacements récents. */
export function ReplaceBar(): React.JSX.Element {
  const { t } = useTranslation()
  const replacement = useSearchStore((s) => s.replacement)
  const setReplacement = useSearchStore((s) => s.setReplacement)
  const results = useSearchStore((s) => s.results)
  const excluded = useSearchStore((s) => s.excluded)
  const loading = useSearchStore((s) => s.loading)
  const regex = useSearchStore((s) => s.query.options.regex)
  const confirming = useSearchStore((s) => s.confirming)
  const setConfirming = useSearchStore((s) => s.setConfirming)
  const replaceAll = useSearchStore((s) => s.replaceAll)
  const batches = useSearchStore((s) => s.batches)
  const undo = useSearchStore((s) => s.undo)
  const notice = useSearchStore((s) => s.notice)
  const dismissNotice = useSearchStore((s) => s.dismissNotice)

  const count = replaceCount(results, excluded)
  const nodes = results
    ? results.groups.filter((g) => g.target === 'node' && g.hitCount > 0).length
    : 0
  const recent = batches.slice(0, 3)

  return (
    <div className="search-replace" data-testid="search-replace">
      <label className="field">
        <span className="field__label">{t('search.replace.label')}</span>
        <input
          className="field__input"
          value={replacement}
          maxLength={5000}
          aria-describedby="search-replace-hint"
          data-testid="search-replace-input"
          onChange={(e) => setReplacement(e.target.value)}
        />
      </label>
      <p id="search-replace-hint" className="search-hint">
        {regex ? t('search.replace.regexHint') : t('search.replace.hint')}
      </p>
      <div className="search-replace__actions">
        <button
          type="button"
          className="btn btn--primary"
          disabled={count === 0 || loading}
          data-testid="search-replace-all"
          onClick={() => setConfirming(true)}
        >
          {count === 0 ? t('search.replace.toggle') : t('search.replace.all', { count })}
        </button>
      </div>

      {notice && (
        <p className="search-notice" role="status" data-testid="search-notice">
          {notice.kind === 'replaced'
            ? t('search.replace.done', { hits: notice.hits, nodes: notice.nodes })
            : t('search.replace.undone', { nodes: notice.nodes })}
          {notice.skipped > 0 &&
            ` ${t(notice.kind === 'replaced' ? 'search.replace.stale' : 'search.replace.skipped', { count: notice.skipped })}`}{' '}
          <button type="button" className="link-btn" onClick={dismissNotice}>
            {t('common.close')}
          </button>
        </p>
      )}

      {recent.length > 0 && (
        <div className="search-history">
          <h3 className="search-section-title">{t('search.replace.history')}</h3>
          <ul>
            {recent.map((b) => (
              <li key={b.id} className="search-history__row">
                <span>
                  <strong>{b.search}</strong> →{' '}
                  <strong>{b.replacement || t('search.replace.nothing')}</strong>
                  <br />
                  <small>
                    {t('search.replace.historyDetail', { hits: b.hits, nodes: b.nodes })} ·{' '}
                    {formatDateTime(b.createdAt)}
                  </small>
                </span>
                {b.undone ? (
                  <small>{t('search.replace.alreadyUndone')}</small>
                ) : (
                  <button
                    type="button"
                    className="btn btn--ghost"
                    data-testid="search-undo"
                    onClick={() => void undo(b.id)}
                  >
                    <Undo2 size={14} aria-hidden="true" /> {t('search.replace.undo')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title={t('search.replace.confirmTitle', { count })}
          text={
            (results?.truncated ? `${t('search.replace.confirmTruncated')} ` : '') +
            t('search.replace.confirmText', { nodes })
          }
          confirmLabel={t('search.replace.confirm')}
          danger
          onConfirm={() => void replaceAll()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  )
}
