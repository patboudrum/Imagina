import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import './overlays.css'

interface Props {
  title: string
  text: string
  confirmLabel: string
  /** Action destructrice : le bouton de confirmation est mis en garde (rouge). */
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmation avant une action irréversible. Le focus démarre sur « Annuler ». */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel
}: Props): React.JSX.Element {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement
    cancelRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus()
    }
  }, [])

  return (
    <div className="modal__overlay" onMouseDown={onCancel}>
      <div
        className="modal modal--small"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-text"
        data-testid="confirm-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onCancel()
          }
        }}
      >
        <h2 id="confirm-title" className="modal__title">
          {title}
        </h2>
        <p id="confirm-text" className="modal__hint">
          {text}
        </p>
        <div className="modal__actions">
          <button type="button" ref={cancelRef} className="btn btn--ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
            onClick={onConfirm}
            data-testid="confirm-ok"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
