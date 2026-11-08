import { useTranslation } from 'react-i18next'
import type { ResearchPreview } from '@shared/research'
import { MarkdownView } from './MarkdownView'

/** Aperçu en lecture seule d'un fichier texte, Markdown ou DOCX. */
export function PreviewView({ preview }: { preview: ResearchPreview }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="research-preview" data-testid="research-preview">
      {preview.type === 'text' ? (
        preview.markdown ? (
          <MarkdownView text={preview.text} />
        ) : (
          <pre className="research-prose research-plain">{preview.text}</pre>
        )
      ) : preview.paragraphs.length === 0 ? (
        <p className="panel-empty">{t('research.preview.emptyDocx')}</p>
      ) : (
        <div className="research-prose" data-testid="docx-view">
          {preview.paragraphs.map((p, i) => {
            if (p.style === 'h1') return <h1 key={i}>{p.text}</h1>
            if (p.style === 'h2') return <h2 key={i}>{p.text}</h2>
            if (p.style === 'h3') return <h3 key={i}>{p.text}</h3>
            if (p.style === 'li')
              return (
                <p key={i} className="research-prose__li">
                  {p.text}
                </p>
              )
            return p.text === '' ? <br key={i} /> : <p key={i}>{p.text}</p>
          })}
        </div>
      )}
      {preview.truncated && (
        <p className="field__hint" data-testid="preview-truncated">
          {t('research.preview.truncated')}
        </p>
      )}
    </div>
  )
}
