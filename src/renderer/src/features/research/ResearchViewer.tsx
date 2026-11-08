import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpen } from 'lucide-react'
import { formatFileSize, type ResearchItemSummary } from '@shared/research'
import { api } from '@renderer/lib/api'
import { ImageViewer } from './ImageViewer'
import { PreviewView } from './PreviewView'
import { useResearchFile, useResearchPreview } from './use-research-data'

// Le moteur PDF est lourd : chargé seulement quand un PDF est affiché.
const PdfViewer = lazy(() => import('./PdfViewer'))

function RevealButton({ id }: { id: number }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="btn"
      data-testid="research-reveal"
      onClick={() => void api().research.reveal(id)}
    >
      <FolderOpen size={14} aria-hidden="true" /> {t('research.file.reveal')}
    </button>
  )
}

function Problem({ code }: { code: string }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <p className="panel-empty" role="alert" data-testid="research-file-error">
      {code === 'io-error' ? t('research.file.missing') : t('research.file.unreadable')}
    </p>
  )
}

function ImageContent({ item }: { item: ResearchItemSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const file = useResearchFile(item.id)
  if (file.state === 'loading') return <p className="panel-empty">{t('research.loading')}</p>
  if (file.state === 'error') return <Problem code={file.code} />
  return <ImageViewer file={file.value} alt={item.caption || item.title} />
}

function PdfContent({ item }: { item: ResearchItemSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const file = useResearchFile(item.id)
  if (file.state === 'loading') return <p className="panel-empty">{t('research.loading')}</p>
  if (file.state === 'error') return <Problem code={file.code} />
  return (
    <Suspense fallback={<p className="panel-empty">{t('research.loading')}</p>}>
      <PdfViewer data={file.value.data} />
    </Suspense>
  )
}

function PreviewContent({ item }: { item: ResearchItemSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const preview = useResearchPreview(item.id)
  if (preview.state === 'loading') return <p className="panel-empty">{t('research.loading')}</p>
  if (preview.state === 'error') return <Problem code={preview.code} />
  return <PreviewView preview={preview.value} />
}

/** Contenu d'un document importé : image, PDF, aperçu texte / DOCX, ou simple fiche de fichier. */
export function ResearchViewer({ item }: { item: ResearchItemSummary }): React.JSX.Element | null {
  const { t } = useTranslation()
  switch (item.kind) {
    case 'image':
      return <ImageContent key={item.id} item={item} />
    case 'pdf':
      return <PdfContent key={item.id} item={item} />
    case 'text':
    case 'docx':
      return <PreviewContent key={item.id} item={item} />
    case 'file':
      return (
        <div className="research-filecard" data-testid="research-filecard">
          <p className="research-filecard__name">{item.fileName}</p>
          <p className="field__hint">
            {formatFileSize(item.fileSize)} · {t('research.file.noPreview')}
          </p>
          <RevealButton id={item.id} />
        </div>
      )
    default:
      return null
  }
}

export { RevealButton }
