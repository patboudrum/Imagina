import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, FileText, Layers, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import {
  DETECTED_CHAPTER_LEVEL,
  DETECTED_PART_LEVEL,
  countImport,
  effectiveExclusion
} from '@shared/import'
import type { ImportLevelInfo, ImportPreviewNode } from '@shared/import'
import type { NodeKind } from '@shared/project'
import { formatNumber } from '@renderer/lib/format'
import { useImportStore } from '@renderer/store/import-store'
import { useProjectStore } from '@renderer/store/project-store'
import './import.css'

const KIND_ICON: Record<NodeKind, LucideIcon> = {
  part: Layers,
  chapter: BookOpen,
  scene: FileText
}

function Check({
  checked,
  label,
  onChange,
  testId
}: {
  checked: boolean
  label: string
  onChange: (value: boolean) => void
  testId: string
}): React.JSX.Element {
  return (
    <label className="export-check">
      <input
        type="checkbox"
        checked={checked}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

function levelLabel(
  t: (key: string, options?: Record<string, unknown>) => string,
  info: ImportLevelInfo
): string {
  const sample = info.sample
    ? ` — « ${info.sample.length > 40 ? `${info.sample.slice(0, 40)}…` : info.sample} »`
    : ''
  const key =
    info.level === DETECTED_CHAPTER_LEVEL
      ? 'import.levelDetected'
      : info.level === 0
        ? 'import.levelTitle'
        : 'import.level'
  return `${t(key, { level: info.level, count: info.count })}${sample}`
}

/** Boîte « Importer un manuscrit » : réglages du découpage, aperçu avec cases, confirmation. */
export function ImportDialog(): React.JSX.Element | null {
  const { t } = useTranslation()
  const preview = useImportStore((s) => s.preview)
  const options = useImportStore((s) => s.options)
  const excluded = useImportStore((s) => s.excluded)
  const parentId = useImportStore((s) => s.parentId)
  const working = useImportStore((s) => s.working)
  const loading = useImportStore((s) => s.loading)
  const errorCode = useImportStore((s) => s.errorCode)
  const setOptions = useImportStore((s) => s.setOptions)
  const toggleExcluded = useImportStore((s) => s.toggleExcluded)
  const setParent = useImportStore((s) => s.setParent)
  const apply = useImportStore((s) => s.apply)
  const close = useImportStore((s) => s.close)
  const clearError = useImportStore((s) => s.clearError)
  const nodes = useProjectStore((s) => s.nodes)
  const firstRef = useRef<HTMLSelectElement>(null)
  const open = preview !== null

  useEffect(() => {
    if (open) firstRef.current?.focus()
  }, [open])

  const skipped = useMemo(
    () => (preview ? effectiveExclusion(preview.nodes, new Set(excluded)) : new Set<number>()),
    [preview, excluded]
  )
  if (!preview || !options) return null

  const totals = countImport(preview.nodes, new Set(excluded))
  const nothing = totals.chapters + totals.scenes + totals.parts === 0
  const parts = nodes.filter((n) => n.kind === 'part' && !n.trashed)
  const canChooseParent = totals.parts === 0 && parts.length > 0
  const chapterLevels = preview.levels.filter((l) => l.level !== DETECTED_PART_LEVEL)
  const warnings = preview.warnings
  const busy = working || loading

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape' && !working) {
      e.preventDefault()
      e.stopPropagation()
      void close()
    }
  }

  const levelValue = options.chapterLevel === null ? 'none' : String(options.chapterLevel)

  return (
    <div className="modal__overlay" onMouseDown={() => !working && void close()}>
      <div
        className="modal import"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        aria-busy={busy}
        data-testid="import-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <header className="import__head">
          <div>
            <h2 id="import-title" className="modal__title">
              {t('import.title')}
            </h2>
            <p className="modal__hint" data-testid="import-file">
              {t('import.file', {
                name: preview.fileName,
                format: t(`import.formats.${preview.format}`)
              })}
            </p>
          </div>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void close()}
            disabled={working}
            aria-label={t('common.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {errorCode && (
          <div
            className="banner banner--error import__banner"
            role="alert"
            data-testid="import-error"
          >
            <span>{t(`errors.${errorCode}`)}</span>
            <button
              type="button"
              className="banner__close"
              onClick={clearError}
              aria-label={t('common.close')}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="import__body">
          <section className="import__settings" aria-label={t('import.settings')}>
            <div className="field">
              <label className="field__label" htmlFor="import-level">
                {t('import.chapterLevel')}
              </label>
              <select
                id="import-level"
                ref={firstRef}
                className="field__input"
                value={levelValue}
                data-testid="import-level"
                onChange={(e) =>
                  void setOptions({
                    chapterLevel: e.target.value === 'none' ? null : Number(e.target.value)
                  })
                }
              >
                <option value="none">{t('import.levelNone')}</option>
                {chapterLevels.map((info) => (
                  <option key={info.level} value={info.level}>
                    {levelLabel(t, info)}
                  </option>
                ))}
              </select>
              <p className="export-hint">{t('import.chapterLevelHint')}</p>
            </div>

            {(preview.hasDetectableTitles || options.detectTitles) && (
              <Check
                checked={options.detectTitles}
                label={t('import.detectTitles')}
                testId="import-detect"
                onChange={(detectTitles) => {
                  // Sans titres repérés, le niveau 102 n'existe plus : on revient à « aucun ».
                  const patch =
                    !detectTitles && options.chapterLevel === DETECTED_CHAPTER_LEVEL
                      ? { detectTitles, chapterLevel: null }
                      : { detectTitles }
                  void setOptions(patch)
                }}
              />
            )}
            {preview.hasBreaks && (
              <Check
                checked={options.splitOnBreaks}
                label={t('import.splitBreaks')}
                testId="import-breaks"
                onChange={(splitOnBreaks) => void setOptions({ splitOnBreaks })}
              />
            )}
            {preview.sceneLevel !== null && (
              <Check
                checked={options.splitOnSubheadings}
                label={t('import.splitSubheadings')}
                testId="import-subheadings"
                onChange={(splitOnSubheadings) => void setOptions({ splitOnSubheadings })}
              />
            )}
            <Check
              checked={options.typography}
              label={t('import.typography')}
              testId="import-typography"
              onChange={(typography) => void setOptions({ typography })}
            />

            {canChooseParent && (
              <div className="field">
                <label className="field__label" htmlFor="import-parent">
                  {t('import.parent')}
                </label>
                <select
                  id="import-parent"
                  className="field__input"
                  value={parentId === null ? '' : String(parentId)}
                  data-testid="import-parent"
                  onChange={(e) => setParent(e.target.value === '' ? null : Number(e.target.value))}
                >
                  <option value="">{t('import.parentEnd')}</option>
                  {parts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title || t('outline.untitled')}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <p className="export-hint">{t('import.safe')}</p>
          </section>

          <section className="import__preview" aria-label={t('import.preview')}>
            <h3 className="import__heading">{t('import.preview')}</h3>
            {preview.nodes.length === 0 ? (
              <p className="panel-empty" data-testid="import-nothing">
                {t('import.nothing')}
              </p>
            ) : (
              <ul className="import__tree" data-testid="import-tree">
                {preview.nodes.map((node) => (
                  <PreviewRow
                    key={node.key}
                    node={node}
                    off={skipped.has(node.key)}
                    explicitlyOff={excluded.includes(node.key)}
                    onToggle={() => toggleExcluded(node.key)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        {(warnings.images > 0 ||
          warnings.footnotes > 0 ||
          warnings.tables > 0 ||
          warnings.encoding !== null) && (
          <ul className="import__warnings" data-testid="import-warnings">
            {warnings.images > 0 && (
              <li>
                <TriangleAlert size={14} aria-hidden="true" />{' '}
                {t('import.warnImages', { count: warnings.images })}
              </li>
            )}
            {warnings.footnotes > 0 && (
              <li>
                <TriangleAlert size={14} aria-hidden="true" />{' '}
                {t('import.warnFootnotes', { count: warnings.footnotes })}
              </li>
            )}
            {warnings.tables > 0 && (
              <li>
                <TriangleAlert size={14} aria-hidden="true" />{' '}
                {t('import.warnTables', { count: warnings.tables })}
              </li>
            )}
            {warnings.encoding !== null && (
              <li>
                <TriangleAlert size={14} aria-hidden="true" />{' '}
                {t('import.warnEncoding', { encoding: warnings.encoding })}
              </li>
            )}
          </ul>
        )}

        <footer className="import__foot">
          <p className="import__totals" role="status" data-testid="import-totals">
            {nothing
              ? t('import.nothingSelected')
              : [
                  totals.parts > 0 ? t('import.partsCount', { count: totals.parts }) : null,
                  totals.chapters > 0
                    ? t('import.chaptersCount', { count: totals.chapters })
                    : null,
                  totals.scenes > 0 ? t('import.scenesCount', { count: totals.scenes }) : null,
                  t('import.wordsCount', {
                    count: totals.words,
                    formatted: formatNumber(totals.words)
                  })
                ]
                  .filter((x) => x !== null)
                  .join(' · ')}
          </p>
          <div className="modal__actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => void close()}
              disabled={working}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={nothing || busy}
              onClick={() => void apply()}
              data-testid="import-apply"
            >
              {working ? t('import.working') : t('import.apply')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

function PreviewRow({
  node,
  off,
  explicitlyOff,
  onToggle
}: {
  node: ImportPreviewNode
  off: boolean
  explicitlyOff: boolean
  onToggle: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const Icon = KIND_ICON[node.kind]
  const title = node.title || t('outline.untitled')
  return (
    <li
      className={`import__row${off ? ' import__row--off' : ''}`}
      style={{ paddingInlineStart: `calc(var(--space-2) + ${node.depth} * var(--space-4))` }}
      data-testid="import-row"
      data-kind={node.kind}
    >
      <label className="import__label">
        <input
          type="checkbox"
          checked={!off}
          // Un élément emporté par son parent écarté ne se rétablit pas seul.
          disabled={off && !explicitlyOff}
          aria-label={t('import.include', { title })}
          onChange={onToggle}
        />
        <Icon size={15} aria-hidden="true" />
        <span className="import__title">{title}</span>
        {node.kind === 'scene' && (
          <small className="import__words">
            {t('outline.wordsShort', { formatted: formatNumber(node.words) })}
          </small>
        )}
      </label>
      {node.kind === 'scene' && node.excerpt !== '' && (
        <p className="import__excerpt">{node.excerpt}</p>
      )}
    </li>
  )
}
