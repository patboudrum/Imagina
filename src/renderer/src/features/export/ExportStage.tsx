import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, FolderOpen } from 'lucide-react'
import { EXPORT_FORMATS, EXPORT_MODES } from '@shared/export'
import { formatNumber } from '@renderer/lib/format'
import { useExportStore } from '@renderer/store/export-store'
import { OptionsForm } from './OptionsForm'
import { PreviewPane } from './PreviewPane'
import { ScopePicker } from './ScopePicker'
import './export.css'

/** Zone centrale de l'Export : format et mode, réglages à gauche, aperçu à droite, bouton d'export. */
export function ExportStage(): React.JSX.Element {
  const { t } = useTranslation()
  const format = useExportStore((s) => s.options.format)
  const mode = useExportStore((s) => s.options.mode)
  const setFormat = useExportStore((s) => s.setFormat)
  const setMode = useExportStore((s) => s.setMode)
  const busy = useExportStore((s) => s.busy)
  const outcome = useExportStore((s) => s.outcome)
  const errorCode = useExportStore((s) => s.errorCode)
  const preview = useExportStore((s) => s.preview)
  const run = useExportStore((s) => s.run)
  const reveal = useExportStore((s) => s.reveal)
  const loadMeta = useExportStore((s) => s.loadMeta)

  useEffect(() => {
    void loadMeta()
  }, [loadMeta])

  const empty = preview !== null && preview.scenes === 0

  return (
    <div className="export-stage" data-testid="export-stage">
      <div className="export-bar" role="group" aria-label={t('export.bar.label')}>
        <div className="stats-filters__group">
          <span className="stats-filters__label" id="export-format-label">
            {t('export.bar.format')}
          </span>
          <div className="seg" role="group" aria-labelledby="export-format-label">
            {EXPORT_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                className={`seg__btn${format === f ? ' seg__btn--on' : ''}`}
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
                data-testid={`format-${f}`}
              >
                {t(`export.formats.${f}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="stats-filters__group">
          <span className="stats-filters__label" id="export-mode-label">
            {t('export.bar.mode')}
          </span>
          <div className="seg" role="group" aria-labelledby="export-mode-label">
            {EXPORT_MODES.map((m) => (
              <button
                key={m}
                type="button"
                className={`seg__btn${mode === m ? ' seg__btn--on' : ''}`}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                data-testid={`mode-${m}`}
              >
                {t(`export.modes.${m}`)}
              </button>
            ))}
          </div>
        </div>
        <p className="export-bar__hint">{t(`export.modes.${mode}Hint`)}</p>
      </div>

      <div className="export-body">
        <div className="export-side">
          <details className="export-group" open>
            <summary>{t('export.scope.title')}</summary>
            <div className="export-group__body">
              <ScopePicker />
            </div>
          </details>
          <OptionsForm />
        </div>
        <PreviewPane />
      </div>

      <footer className="export-footer">
        <div className="export-footer__status" aria-live="polite">
          {errorCode && (
            <p className="stat-note stat-note--error" role="alert" data-testid="export-error">
              {t(`errors.${errorCode}`)}
            </p>
          )}
          {outcome?.kind === 'export' && (
            <p className="export-ok" data-testid="export-done">
              {t('export.done.export', {
                scenes: t('export.units.scenes', {
                  count: outcome.result.scenes,
                  n: outcome.result.scenes
                }),
                words: t('export.units.words', {
                  count: outcome.result.words,
                  n: formatNumber(outcome.result.words)
                }),
                size: formatNumber(Math.max(1, Math.round(outcome.result.bytes / 1024)))
              })}
              <button type="button" className="btn btn--ghost" onClick={() => void reveal()}>
                <FolderOpen size={16} aria-hidden="true" />
                {t('export.done.reveal')}
              </button>
            </p>
          )}
          {outcome?.kind === 'archive' && (
            <p className="export-ok" data-testid="archive-done">
              {t('export.done.archive', {
                files: outcome.result.files,
                size: formatNumber(Math.max(1, Math.round(outcome.result.bytes / 1024)))
              })}
              <button type="button" className="btn btn--ghost" onClick={() => void reveal()}>
                <FolderOpen size={16} aria-hidden="true" />
                {t('export.done.reveal')}
              </button>
            </p>
          )}
          {outcome?.kind === 'saved-template' && (
            <p className="export-ok" data-testid="template-saved">
              {t('export.done.template', { name: outcome.name })}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy !== null || empty}
          onClick={() => void run()}
          data-testid="export-run"
        >
          <Download size={16} aria-hidden="true" />
          {busy === 'export'
            ? t('export.run.busy')
            : t('export.run.action', { format: t(`export.formats.${format}`) })}
        </button>
      </footer>
    </div>
  )
}
