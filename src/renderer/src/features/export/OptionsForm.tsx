import { useTranslation } from 'react-i18next'
import { ImagePlus, Trash2 } from 'lucide-react'
import {
  CHAPTER_STYLES,
  EXPORT_LIMITS,
  FONT_FAMILIES,
  PAGE_SIZES,
  RUNNING_HEADERS,
  SCENE_SEPARATORS,
  type ExportContent,
  type ExportStyle
} from '@shared/export'
import { useExportStore } from '@renderer/store/export-store'
import { styleFields, supportsCover, type StyleField } from './export-fields'

function Toggle({
  checked,
  label,
  hint,
  onChange,
  testId
}: {
  checked: boolean
  label: string
  hint?: string
  onChange: (value: boolean) => void
  testId: string
}): React.JSX.Element {
  return (
    <label className="export-check" title={hint}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        data-testid={testId}
      />
      <span>{label}</span>
    </label>
  )
}

function Select<T extends string>({
  id,
  label,
  value,
  values,
  optionLabel,
  onChange
}: {
  id: string
  label: string
  value: T
  values: readonly T[]
  optionLabel: (value: T) => string
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="field__input"
        value={value}
        data-testid={id}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {values.map((v) => (
          <option key={v} value={v}>
            {optionLabel(v)}
          </option>
        ))}
      </select>
    </div>
  )
}

function NumberField({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  unit: string
  onChange: (value: number) => void
}): React.JSX.Element {
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <span className="export-number">
        <input
          id={id}
          type="number"
          className="field__input"
          value={value}
          min={min}
          max={max}
          step={step}
          data-testid={id}
          onChange={(e) => {
            const n = e.target.valueAsNumber
            if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
          }}
        />
        <span aria-hidden="true">{unit}</span>
      </span>
    </div>
  )
}

/** Contenu à inclure, mise en page (selon le format et le mode) et couverture. */
export function OptionsForm(): React.JSX.Element {
  const { t } = useTranslation()
  const options = useExportStore((s) => s.options)
  const cover = useExportStore((s) => s.cover)
  const patchContent = useExportStore((s) => s.patchContent)
  const patchStyle = useExportStore((s) => s.patchStyle)
  const pickCover = useExportStore((s) => s.pickCover)
  const removeCover = useExportStore((s) => s.removeCover)

  const { format, mode, content, style } = options
  const fields = styleFields(format, mode)
  const has = (f: StyleField): boolean => fields.includes(f)
  const draft = mode === 'draft'
  const c = (key: keyof ExportContent, value: boolean): void => patchContent({ [key]: value })
  const s = <K extends keyof ExportStyle>(key: K, value: ExportStyle[K]): void =>
    patchStyle({ [key]: value } as Partial<ExportStyle>)

  return (
    <div className="export-options">
      <details className="export-group" open>
        <summary>{t('export.content.title')}</summary>
        <div className="export-group__body">
          <Toggle
            checked={content.titlePage}
            label={t('export.content.titlePage')}
            onChange={(v) => c('titlePage', v)}
            testId="opt-titlePage"
          />
          <Toggle
            checked={content.toc}
            label={t('export.content.toc')}
            hint={t('export.content.tocHint')}
            onChange={(v) => c('toc', v)}
            testId="opt-toc"
          />
          {draft && (
            <fieldset className="export-draft">
              <legend>{t('export.content.draftTitle')}</legend>
              <Toggle
                checked={content.synopsis}
                label={t('export.content.synopsis')}
                onChange={(v) => c('synopsis', v)}
                testId="opt-synopsis"
              />
              <Toggle
                checked={content.notes}
                label={t('export.content.notes')}
                onChange={(v) => c('notes', v)}
                testId="opt-notes"
              />
              <Toggle
                checked={content.status}
                label={t('export.content.status')}
                onChange={(v) => c('status', v)}
                testId="opt-status"
              />
              <Toggle
                checked={content.sceneNumbers}
                label={t('export.content.sceneNumbers')}
                onChange={(v) => c('sceneNumbers', v)}
                testId="opt-sceneNumbers"
              />
              <Toggle
                checked={content.sceneTitles}
                label={t('export.content.sceneTitles')}
                onChange={(v) => c('sceneTitles', v)}
                testId="opt-sceneTitles"
              />
              <Toggle
                checked={content.watermark}
                label={t('export.content.watermark')}
                onChange={(v) => c('watermark', v)}
                testId="opt-watermark"
              />
              <p className="export-hint">{t('export.content.draftHint')}</p>
            </fieldset>
          )}
          {!draft && <p className="export-hint">{t('export.content.finalHint')}</p>}
        </div>
      </details>

      {fields.length > 0 && (
        <details className="export-group" open>
          <summary>{t('export.style.title')}</summary>
          <div className="export-group__body export-grid">
            {has('fontFamily') && (
              <Select
                id="opt-fontFamily"
                label={t('export.style.fontFamily')}
                value={style.fontFamily}
                values={FONT_FAMILIES}
                optionLabel={(v) => t(`export.style.fonts.${v}`)}
                onChange={(v) => s('fontFamily', v)}
              />
            )}
            {has('fontSize') && (
              <NumberField
                id="opt-fontSize"
                label={t('export.style.fontSize')}
                value={style.fontSize}
                min={EXPORT_LIMITS.fontSizeMin}
                max={EXPORT_LIMITS.fontSizeMax}
                step={0.5}
                unit="pt"
                onChange={(v) => s('fontSize', v)}
              />
            )}
            {has('lineHeight') && (
              <NumberField
                id="opt-lineHeight"
                label={t('export.style.lineHeight')}
                value={style.lineHeight}
                min={EXPORT_LIMITS.lineHeightMin}
                max={EXPORT_LIMITS.lineHeightMax}
                step={0.05}
                unit="×"
                onChange={(v) => s('lineHeight', v)}
              />
            )}
            {has('pageSize') && (
              <Select
                id="opt-pageSize"
                label={t('export.style.pageSize')}
                value={style.pageSize}
                values={PAGE_SIZES}
                optionLabel={(v) => t(`export.style.pages.${v}`)}
                onChange={(v) => s('pageSize', v)}
              />
            )}
            {has('marginMm') && (
              <NumberField
                id="opt-marginMm"
                label={t('export.style.margin')}
                value={style.marginMm}
                min={EXPORT_LIMITS.marginMin}
                max={EXPORT_LIMITS.marginMax}
                step={1}
                unit="mm"
                onChange={(v) => s('marginMm', v)}
              />
            )}
            {has('runningHeader') && (
              <Select
                id="opt-runningHeader"
                label={t('export.style.runningHeader')}
                value={style.runningHeader}
                values={RUNNING_HEADERS}
                optionLabel={(v) => t(`export.style.headers.${v}`)}
                onChange={(v) => s('runningHeader', v)}
              />
            )}
            {has('chapterStyle') && (
              <Select
                id="opt-chapterStyle"
                label={t('export.style.chapterStyle')}
                value={style.chapterStyle}
                values={CHAPTER_STYLES}
                optionLabel={(v) => t(`export.style.chapters.${v}`)}
                onChange={(v) => s('chapterStyle', v)}
              />
            )}
            {has('sceneSeparator') && (
              <Select
                id="opt-sceneSeparator"
                label={t('export.style.sceneSeparator')}
                value={style.sceneSeparator}
                values={SCENE_SEPARATORS}
                optionLabel={(v) => t(`export.style.separators.${v}`)}
                onChange={(v) => s('sceneSeparator', v)}
              />
            )}
            <div className="export-grid__wide">
              {has('justify') && (
                <Toggle
                  checked={style.justify}
                  label={t('export.style.justify')}
                  onChange={(v) => s('justify', v)}
                  testId="opt-justify"
                />
              )}
              {has('paragraphIndent') && (
                <Toggle
                  checked={style.paragraphIndent}
                  label={t('export.style.indent')}
                  onChange={(v) => s('paragraphIndent', v)}
                  testId="opt-indent"
                />
              )}
              {has('pageNumbers') && (
                <Toggle
                  checked={style.pageNumbers}
                  label={t('export.style.pageNumbers')}
                  onChange={(v) => s('pageNumbers', v)}
                  testId="opt-pageNumbers"
                />
              )}
              {has('chapterPageBreak') && (
                <Toggle
                  checked={style.chapterPageBreak}
                  label={t('export.style.pageBreak')}
                  onChange={(v) => s('chapterPageBreak', v)}
                  testId="opt-pageBreak"
                />
              )}
              {has('frenchTypography') && (
                <Toggle
                  checked={style.frenchTypography}
                  label={t('export.style.french')}
                  hint={t('export.style.frenchHint')}
                  onChange={(v) => s('frenchTypography', v)}
                  testId="opt-french"
                />
              )}
            </div>
          </div>
        </details>
      )}
      {draft && fields.length === 0 && (
        <p className="export-hint export-hint--pad">{t('export.style.draftSimple')}</p>
      )}

      {supportsCover(format) && (
        <details className="export-group" open>
          <summary>{t('export.cover.title')}</summary>
          <div className="export-group__body">
            {cover ? (
              <div className="export-cover">
                <img src={cover.dataUrl} alt={t('export.cover.alt')} data-testid="cover-image" />
                <div className="export-cover__side">
                  <Toggle
                    checked={content.cover}
                    label={t('export.cover.use')}
                    onChange={(v) => c('cover', v)}
                    testId="opt-cover"
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void pickCover()}
                    data-testid="cover-change"
                  >
                    <ImagePlus size={16} aria-hidden="true" />
                    {t('export.cover.change')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => void removeCover()}
                    data-testid="cover-remove"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    {t('export.cover.remove')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="export-cover export-cover--empty">
                <p className="export-hint">{t('export.cover.none')}</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void pickCover()}
                  data-testid="cover-pick"
                >
                  <ImagePlus size={16} aria-hidden="true" />
                  {t('export.cover.choose')}
                </button>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  )
}
