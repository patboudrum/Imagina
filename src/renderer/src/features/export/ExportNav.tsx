import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, BookMarked, FileText, Trash2 } from 'lucide-react'
import type { ExportTemplate } from '@shared/export'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { activeTemplate, allTemplates, useExportStore } from '@renderer/store/export-store'
import { SaveTemplateDialog } from './SaveTemplateDialog'

/** Panneau de gauche de l'Export : modèles (intégrés et les vôtres) et archive complète du projet. */
export function ExportNav(): React.JSX.Element {
  const { t } = useTranslation()
  const options = useExportStore((s) => s.options)
  const templates = useExportStore((s) => s.templates)
  const busy = useExportStore((s) => s.busy)
  const applyTemplate = useExportStore((s) => s.applyTemplate)
  const deleteTemplate = useExportStore((s) => s.deleteTemplate)
  const archive = useExportStore((s) => s.archive)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<ExportTemplate | null>(null)

  const active = activeTemplate(options, templates)
  const label = (tpl: ExportTemplate): string =>
    tpl.builtin ? t(`export.templates.builtin.${tpl.id.replace('builtin:', '')}`) : tpl.name
  const hint = (tpl: ExportTemplate): string =>
    tpl.builtin
      ? t(`export.templates.builtinHint.${tpl.id.replace('builtin:', '')}`)
      : t('export.templates.userHint', {
          format: t(`export.formats.${tpl.options.format}`),
          mode: t(`export.modes.${tpl.options.mode}`)
        })

  return (
    <nav className="export-nav" aria-label={t('sections.export.navTitle')} data-testid="export-nav">
      <h3 className="export-nav__heading">{t('export.templates.title')}</h3>
      <ul className="export-nav__list">
        {allTemplates(templates).map((tpl) => (
          <li key={tpl.id} className="export-nav__row">
            <button
              type="button"
              className={`stats-nav__item${active?.id === tpl.id ? ' stats-nav__item--on' : ''}`}
              aria-current={active?.id === tpl.id ? 'true' : undefined}
              onClick={() => applyTemplate(tpl.id)}
              data-testid={`template-${tpl.id}`}
            >
              <FileText size={18} aria-hidden="true" />
              <span>
                <strong>{label(tpl)}</strong>
                <small>{hint(tpl)}</small>
              </span>
            </button>
            {!tpl.builtin && (
              <button
                type="button"
                className="btn btn--ghost export-nav__delete"
                aria-label={t('export.templates.delete', { name: tpl.name })}
                title={t('export.templates.delete', { name: tpl.name })}
                onClick={() => setRemoving(tpl)}
                data-testid={`template-delete-${tpl.id}`}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn"
        onClick={() => setSaving(true)}
        data-testid="template-new"
      >
        <BookMarked size={16} aria-hidden="true" />
        {t('export.templates.saveCurrent')}
      </button>

      <h3 className="export-nav__heading export-nav__heading--spaced">
        {t('export.archive.title')}
      </h3>
      <p className="export-hint">{t('export.archive.hint')}</p>
      <button
        type="button"
        className="btn"
        disabled={busy !== null}
        onClick={() => void archive()}
        data-testid="export-archive"
      >
        <Archive size={16} aria-hidden="true" />
        {busy === 'archive' ? t('export.archive.busy') : t('export.archive.action')}
      </button>

      {saving && <SaveTemplateDialog onClose={() => setSaving(false)} />}
      {removing && (
        <ConfirmDialog
          title={t('export.templates.deleteTitle')}
          text={t('export.templates.deleteText', { name: removing.name })}
          confirmLabel={t('common.delete')}
          danger
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            void deleteTemplate(removing.id)
            setRemoving(null)
          }}
        />
      )}
    </nav>
  )
}
