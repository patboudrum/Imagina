import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize2, Minus, Plus } from 'lucide-react'
import type { ResearchFileData } from '@shared/research'

const STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]

/** Image avec zoom : « Ajuster » (tient dans la zone), 100 %, ou un facteur choisi. */
export function ImageViewer({
  file,
  alt
}: {
  file: ResearchFileData
  alt: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [url, setUrl] = useState<string | null>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  /** null = ajusté à la zone. */
  const [zoom, setZoom] = useState<number | null>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  const frame = useRef<HTMLDivElement>(null)

  // Adresse temporaire de l'image : une ressource du navigateur, créée puis libérée avec le composant.
  useEffect(() => {
    const blob = new Blob([file.data.slice()], { type: file.mime })
    const objectUrl = URL.createObjectURL(blob)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  // Taille de la zone d'affichage (pour calculer le facteur du mode « Ajuster »).
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const observer = new ResizeObserver(() =>
      setBox({ w: element.clientWidth, h: element.clientHeight })
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  /** Facteur affiché (en mode ajusté : celui qui fait tenir l'image dans la zone). */
  const shownScale = (): number => {
    if (zoom !== null) return zoom
    if (!box || !natural) return 1
    return Math.min(1, box.w / natural.w, box.h / natural.h)
  }

  const step = (direction: 1 | -1): void => {
    const current = shownScale()
    const next =
      direction > 0
        ? STEPS.find((s) => s > current + 0.001)
        : [...STEPS].reverse().find((s) => s < current - 0.001)
    if (next !== undefined) setZoom(next)
  }

  const percent = Math.round(shownScale() * 100)

  return (
    <div className="research-image">
      <div className="research-viewer__bar" role="toolbar" aria-label={t('research.image.toolbar')}>
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.image.zoomOut')}
          title={t('research.image.zoomOut')}
          data-testid="image-zoom-out"
          onClick={() => step(-1)}
        >
          <Minus size={15} aria-hidden="true" />
        </button>
        <output className="research-viewer__value" data-testid="image-zoom-value">
          {percent} %
        </output>
        <button
          type="button"
          className="tool-btn"
          aria-label={t('research.image.zoomIn')}
          title={t('research.image.zoomIn')}
          data-testid="image-zoom-in"
          onClick={() => step(1)}
        >
          <Plus size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          data-testid="image-zoom-fit"
          aria-pressed={zoom === null}
          onClick={() => setZoom(null)}
        >
          <Maximize2 size={14} aria-hidden="true" /> {t('research.image.fit')}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          data-testid="image-zoom-actual"
          onClick={() => setZoom(1)}
        >
          {t('research.image.actual')}
        </button>
      </div>
      <div
        ref={frame}
        className={`research-image__frame${zoom === null ? ' research-image__frame--fit' : ''}`}
        tabIndex={0}
        aria-label={t('research.image.frame')}
        onWheel={(e) => {
          if (!e.ctrlKey) return
          e.preventDefault()
          step(e.deltaY < 0 ? 1 : -1)
        }}
      >
        {url && (
          <img
            src={url}
            alt={alt}
            data-testid="research-image"
            draggable={false}
            style={
              zoom !== null && natural
                ? { width: natural.w * zoom, height: natural.h * zoom, maxWidth: 'none' }
                : undefined
            }
            onLoad={(e) =>
              setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
            }
          />
        )}
      </div>
    </div>
  )
}
