import { useMemo } from 'react'
import { parseMarkdown, type Block, type Inline } from '@renderer/lib/markdown'

function renderInline(items: readonly Inline[]): React.ReactNode[] {
  return items.map((item, i) => {
    switch (item.t) {
      case 'text':
        return item.v
      case 'code':
        return <code key={i}>{item.v}</code>
      case 'strong':
        return <strong key={i}>{renderInline(item.c)}</strong>
      case 'em':
        return <em key={i}>{renderInline(item.c)}</em>
      case 'link':
        // Les adresses http(s) s'ouvrent dans le navigateur du système (jamais dans l'application).
        return (
          <a key={i} href={item.href} target="_blank" rel="noreferrer noopener">
            {renderInline(item.c)}
          </a>
        )
    }
  })
}

function renderBlocks(blocks: readonly Block[]): React.ReactNode[] {
  return blocks.map((block, i) => {
    switch (block.t) {
      case 'heading': {
        const Tag = `h${block.level}` as const
        return <Tag key={i}>{renderInline(block.c)}</Tag>
      }
      case 'paragraph':
        return <p key={i}>{renderInline(block.c)}</p>
      case 'quote':
        return <blockquote key={i}>{renderBlocks(block.c)}</blockquote>
      case 'list': {
        const Tag = block.ordered ? 'ol' : 'ul'
        return (
          <Tag key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item)}</li>
            ))}
          </Tag>
        )
      }
      case 'code':
        return (
          <pre key={i}>
            <code>{block.v}</code>
          </pre>
        )
      case 'rule':
        return <hr key={i} />
    }
  })
}

/** Aperçu d'un fichier Markdown (lecture seule). */
export function MarkdownView({ text }: { text: string }): React.JSX.Element {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  return (
    <div className="research-prose research-markdown" data-testid="markdown-view">
      {renderBlocks(blocks)}
    </div>
  )
}
