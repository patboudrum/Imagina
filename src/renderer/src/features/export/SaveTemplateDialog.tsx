import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EXPORT_LIMITS } from '@shared/export'
import { useExportStore } from '@renderer/store/export-store'

/** Nom d'un nouveau modèle (un nom déjà pris remplace ce modèle : la boîte le dit). */
export function SaveTemplateDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  const templates = useExportStore((s) => s.templates)
  const saveTemplate = useExportStore((s) => s.saveTemplate)
  const [name, setName] = useState('')
  const clean = name.replace(/\s+/gu, ' ').trim()
  // La base compare sans tenir compte de la casse ASCII seulement : même règle ici.
  const fold = (text: string): string => text.replace(/[A-Z]/gu, (c) => c.toLowerCase())
  const replaces = templates.some((tpl) => fold(tpl.name) === fold(clean))

  const submit = async (): Promise<void> => {
    if (clean === '') return
    if (await saveTemplate(clean)) onClose()
  }

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <form
        className="modal modal--small"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-template-title"
        data-testid="save-template-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id="save-template-title" className="modal__title">
          {t('export.templates.saveTitle')}
        </h2>
        <p className="modal__hint">{t('export.templates.saveHint')}</p>
        <div className="field">
          <label className="field__label" htmlFor="template-name">
            {t('export.templates.name')}
          </label>
          <input
            id="template-name"
            className="field__input"
            value={name}
            maxLength={EXPORT_LIMITS.templateNameChars}
            placeholder={t('export.templates.namePlaceholder')}
            data-testid="template-name"
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {replaces && (
          <p className="export-hint" data-testid="template-replace">
            {t('export.templates.replaces')}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={clean === ''}
            data-testid="template-save"
          >
            {t('export.templates.save')}
          </button>
        </div>
      </form>
    </div>
  )
}
