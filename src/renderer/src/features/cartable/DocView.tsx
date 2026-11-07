import { Fragment } from 'react'

/**
 * Rendu en lecture seule d'un document ProseMirror (JSON). Volontairement indépendant de
 * TipTap : le manuscrit continu peut afficher des centaines de scènes sans monter d'éditeur.
 * Un type inconnu est affiché par son contenu, jamais ignoré.
 */

interface PmNode {
  type?: string
  text?: string
  attrs?: { level?: number }
  marks?: { type: string }[]
  content?: PmNode[]
}

function renderText(node: PmNode, key: number): React.ReactNode {
  let out: React.ReactNode = node.text ?? ''
  for (const mark of node.marks ?? []) {
    if (mark.type === 'bold') out = <strong>{out}</strong>
    else if (mark.type === 'italic') out = <em>{out}</em>
    else if (mark.type === 'underline') out = <u>{out}</u>
  }
  return <Fragment key={key}>{out}</Fragment>
}

function renderChildren(node: PmNode): React.ReactNode {
  return (node.content ?? []).map((child, i) => renderNode(child, i))
}

function renderNode(node: PmNode, key: number): React.ReactNode {
  switch (node.type) {
    case 'text':
      return renderText(node, key)
    case 'hardBreak':
      return <br key={key} />
    case 'paragraph':
      return <p key={key}>{renderChildren(node)}</p>
    case 'heading': {
      const level = Math.min(Math.max(node.attrs?.level ?? 1, 1), 3)
      const Tag = `h${level + 3}` as 'h4' | 'h5' | 'h6'
      return <Tag key={key}>{renderChildren(node)}</Tag>
    }
    case 'blockquote':
      return <blockquote key={key}>{renderChildren(node)}</blockquote>
    case 'bulletList':
      return <ul key={key}>{renderChildren(node)}</ul>
    case 'orderedList':
      return <ol key={key}>{renderChildren(node)}</ol>
    case 'listItem':
      return <li key={key}>{renderChildren(node)}</li>
    case 'sceneBreak':
      return (
        <div key={key} className="doc-scene-break" role="separator">
          * * *
        </div>
      )
    default:
      return <Fragment key={key}>{renderChildren(node)}</Fragment>
  }
}

export function DocView({ contentJson }: { contentJson: string }): React.JSX.Element {
  let doc: PmNode = {}
  try {
    doc = JSON.parse(contentJson) as PmNode
  } catch {
    /* un document illisible s'affiche vide ; le texte reste intact en base */
  }
  return <div className="doc-view">{renderChildren(doc)}</div>
}
