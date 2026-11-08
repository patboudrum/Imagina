import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import type * as PdfJsModule from 'pdfjs-dist'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

/**
 * Visionneuse PDF (PDF.js, Apache-2.0) : une page à la fois, largeur ajustée à la zone, zoom,
 * texte sélectionnable (calque de texte, styles dans research.css). Chargé à la demande (module
 * séparé, lourd). La feuille de style complète de PDF.js n'est PAS importée : elle redéfinit des
 * variables globales (`--sidebar-width`…) qui casseraient la mise en page de l'application.
 * Les scripts internes des PDF ne sont jamais exécutés (le mode « scripting » reste désactivé).
 */

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

type PdfJs = typeof PdfJsModule
let pdfjsPromise: Promise<PdfJs> | null = null

function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    return pdfjs
  })
  return pdfjsPromise
}

type Status = 'loading' | 'ready' | 'protected' | 'error'

// Le composant parent le remonte à chaque changement de document (clé) : l'état initial est toujours le bon.
export default function PdfViewer({ data }: { data: Uint8Array }): React.JSX.Element {
  const { t } = useTranslation()
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [pageNumber, setPageNumber] = useState(1)
  const [zoomIndex, setZoomIndex] = useState(2)
  const [width, setWidth] = useState(0)
  const [pageInput, setPageInput] = useState('1')
  const scroller = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)

  // Chargement du document.
  useEffect(() => {
    let cancelled = false
    let task: PDFDocumentLoadingTask | null = null
    void loadPdfJs()
      .then(async (pdfjs) => {
        // Le contenu est transféré au moteur : on lui donne une copie.
        // Pas de chargement de ressources par le réseau ou le disque : tout vient du fichier.
        task = pdfjs.getDocument({ data: data.slice(), useWorkerFetch: false, useWasm: false })
        const loaded = await task.promise
        if (cancelled) return
        setDoc(loaded)
        setStatus('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setStatus(
          (error as { name?: string })?.name === 'PasswordException' ? 'protected' : 'error'
        )
      })
    return () => {
      cancelled = true
      if (task) void task.destroy()
    }
  }, [data])

  // Largeur disponible (le panneau de référence peut être étroit).
  useEffect(() => {
    const box = scroller.current
    if (!box) return
    const observer = new ResizeObserver(() => setWidth(box.clientWidth))
    observer.observe(box)
    setWidth(box.clientWidth)
    return () => observer.disconnect()
  }, [])

  // Dessin de la page courante.
  useEffect(() => {
    if (!doc || width === 0) return
    let cancelled = false
    let task: RenderTask | null = null
    void (async () => {
      const pdfjs = await loadPdfJs()
      const page = await doc.getPage(pageNumber)
      if (cancelled) return
      const base = page.getViewport({ scale: 1 })
      const fit = Math.max(0.2, (width - 32) / base.width)
      const scale = fit * (ZOOMS[zoomIndex] ?? 1)
      const viewport = page.getViewport({ scale })
      const canvas = canvasRef.current
      const textLayer = textRef.current
      if (!canvas || !textLayer) return
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.floor(viewport.width * ratio)
      canvas.height = Math.floor(viewport.height * ratio)
      canvas.style.width = `${Math.floor(viewport.width)}px`
      canvas.style.height = `${Math.floor(viewport.height)}px`
      task = page.render({
        canvas,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0]
      })
      try {
        await task.promise
      } catch {
        return // dessin annulé (autre page, autre taille)
      }
      if (cancelled) return
      textLayer.replaceChildren()
      textLayer.style.width = canvas.style.width
      textLayer.style.height = canvas.style.height
      textLayer.style.setProperty('--total-scale-factor', String(scale))
      textLayer.style.setProperty('--scale-factor', String(scale))
      const layer = new pdfjs.TextLayer({
        textContentSource: page.streamTextContent(),
        container: textLayer,
        viewport
      })
      await layer.render().catch(() => undefined)
    })().catch(() => {
      if (!cancelled) setStatus('error')
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, pageNumber, zoomIndex, width])

  const pages = doc?.numPages ?? 0
  const goTo = useCallback(
    (n: number) => {
      const next = Math.min(Math.max(1, Math.round(n)), Math.max(1, pages))
      setPageNumber(next)
      setPageInput(String(next))
      scroller.current?.scrollTo({ top: 0 })
    },
    [pages]
  )

  if (status === 'protected' || status === 'error') {
    return (
      <p className="panel-empty" role="alert" data-testid="pdf-error">
        {t(status === 'protected' ? 'research.pdf.protected' : 'research.pdf.error')}
      </p>
    )
  }

  return (
    <div
      className="research-pdf"
      data-testid="pdf-viewer"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return
        if (e.key === 'PageDown') {
          e.preventDefault()
          goTo(pageNumber + 1)
        } else if (e.key === 'PageUp') {
          e.preventDefault()
          goTo(pageNumber - 1)
        }
      }}
    >
      <div className="research-viewer__bar" role="toolbar" aria-label={t('research.pdf.toolbar')}>
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.pdf.previous')}
          title={t('research.pdf.previous')}
          disabled={pageNumber <= 1}
          data-testid="pdf-previous"
          onClick={() => goTo(pageNumber - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <label className="research-viewer__page">
          <span className="sr-only">{t('research.pdf.page')}</span>
          <input
            className="field__input"
            inputMode="numeric"
            value={pageInput}
            data-testid="pdf-page-input"
            onChange={(e) => setPageInput(e.target.value.replace(/\D/gu, ''))}
            onBlur={() => goTo(Number(pageInput) || pageNumber)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') goTo(Number(pageInput) || pageNumber)
            }}
          />
        </label>
        <span className="research-viewer__value" data-testid="pdf-page-count">
          {t('research.pdf.of', { count: pages })}
        </span>
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.pdf.next')}
          title={t('research.pdf.next')}
          disabled={pageNumber >= pages}
          data-testid="pdf-next"
          onClick={() => goTo(pageNumber + 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <span className="research-viewer__sep" aria-hidden="true" />
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.image.zoomOut')}
          title={t('research.image.zoomOut')}
          disabled={zoomIndex === 0}
          onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
        >
          <Minus size={15} aria-hidden="true" />
        </button>
        <output className="research-viewer__value">
          {Math.round((ZOOMS[zoomIndex] ?? 1) * 100)} %
        </output>
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.image.zoomIn')}
          title={t('research.image.zoomIn')}
          disabled={zoomIndex === ZOOMS.length - 1}
          onClick={() => setZoomIndex((i) => Math.min(ZOOMS.length - 1, i + 1))}
        >
          <Plus size={15} aria-hidden="true" />
        </button>
      </div>
      <div ref={scroller} className="research-pdf__scroll" tabIndex={0}>
        {status === 'loading' && <p className="panel-empty">{t('research.loading')}</p>}
        <div className="research-pdf__page" hidden={status !== 'ready'}>
          <canvas ref={canvasRef} data-testid="pdf-canvas" />
          <div ref={textRef} className="textLayer" />
        </div>
      </div>
    </div>
  )
}
