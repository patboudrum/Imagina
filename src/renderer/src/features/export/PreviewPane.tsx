import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { previewWidthPx } from '@shared/export'
import { formatNumber } from '@renderer/lib/format'
import { useExportStore } from '@renderer/store/export-store'
import { useProjectStore } from '@renderer/store/project-store'

/** Taille (px) d'un élément, suivie à chaque redimensionnement. */
function useBox<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T | null>(null)
  const [box, setBox] = useState({ w: 480, h: 480 })
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const read = (): void => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) setBox({ w: Math.floor(r.width), h: Math.floor(r.height) })
    }
    const observer = new ResizeObserver(read)
    observer.observe(el)
    read()
    return () => observer.disconnect()
  }, [])
  return [ref, box]
}

/** Aperçu : le document composé par le processus principal, dans un cadre sans script ni accès à l'application. */
export function PreviewPane(): React.JSX.Element {
  const { t } = useTranslation()
  const preview = useExportStore((s) => s.preview)
  const loading = useExportStore((s) => s.previewLoading)
  const options = useExportStore((s) => s.options)
  const cover = useExportStore((s) => s.cover)
  const refresh = useExportStore((s) => s.refreshPreview)
  const revision = useProjectStore((s) => s.editorRevision)
  const [frameRef, box] = useBox<HTMLDivElement>()
  // Le document a sa largeur réelle (feuille A4…) ; on le réduit pour qu'il tienne dans la colonne.
  const docWidth = previewWidthPx(options)
  const scale = Math.min(1, box.w / docWidth)

  // L'aperçu suit les réglages (après une courte pause de frappe) et le texte (révision de l'éditeur).
  const key = JSON.stringify(options) + (cover ? '1' : '0') + revision
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 350)
    return () => clearTimeout(timer)
  }, [key, refresh])

  return (
    <section
      className="export-preview"
      aria-label={t('export.preview.title')}
      data-testid="export-preview"
    >
      <header className="export-preview__head">
        <h3>{t('export.preview.title')}</h3>
        {preview && preview.scenes > 0 && (
          <span className="export-preview__count" data-testid="export-count">
            {t('export.preview.count', {
              words: t('export.units.words', {
                count: preview.words,
                n: formatNumber(preview.words)
              }),
              scenes: t('export.units.scenes', { count: preview.scenes, n: preview.scenes })
            })}
          </span>
        )}
      </header>
      <div
        ref={frameRef}
        className={`export-preview__frame${loading ? ' is-loading' : ''}`}
        aria-busy={loading}
      >
        {!preview ? (
          <p className="export-empty">{t('export.preview.loading')}</p>
        ) : preview.scenes === 0 ? (
          <p className="export-empty" data-testid="export-empty">
            {t('export.preview.empty')}
          </p>
        ) : (
          <iframe
            // Aucun droit : pas de script, pas de formulaire, pas d'accès à l'origine de l'application.
            sandbox=""
            title={t('export.preview.frame')}
            srcDoc={preview.html}
            style={{
              width: docWidth,
              height: box.h / scale,
              transform: `scale(${scale})`,
              transformOrigin: '0 0'
            }}
            data-testid="export-frame"
          />
        )}
      </div>
      {preview?.truncated && <p className="export-hint">{t('export.preview.truncated')}</p>}
    </section>
  )
}
