import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { docToPlainText, textToDocJson } from '@shared/prosemirror-text'
import { api, unwrap } from '@renderer/lib/api'
import { Autosaver } from '@renderer/lib/autosave'
import { registerFlush } from '@renderer/lib/flush-registry'
import { useProjectStore } from '@renderer/store/project-store'

interface Props {
  nodeId: number
}

/**
 * Éditeur PROVISOIRE (zone de texte simple) : sert à valider la chaîne de sauvegarde
 * automatique de la phase 2. Il sera remplacé par l'éditeur riche TipTap en phase 3.
 */
export function SceneDraftEditor({ nodeId }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const node = useProjectStore((s) => s.nodes.find((n) => n.id === nodeId))
  const renameNode = useProjectStore((s) => s.renameNode)
  const [text, setText] = useState<string | null>(null)
  const [title, setTitle] = useState(node?.title ?? '')
  const saver = useRef<Autosaver | null>(null)

  // Chargement du contenu et mise en place de l'enregistrement automatique de CETTE scène.
  useEffect(() => {
    let cancelled = false
    const autosaver = new Autosaver({
      save: async (contentJson) => {
        const result = unwrap(await api().nodes.saveContent({ id: nodeId, contentJson }))
        useProjectStore.getState().applySaved(result)
      },
      onStatus: (status) => useProjectStore.getState().setSaveStatus(status)
    })
    saver.current = autosaver
    const unregister = registerFlush(() => autosaver.flush())

    void api()
      .nodes.get(nodeId)
      .then((result) => {
        if (cancelled) return
        setText(docToPlainText(unwrap(result).contentJson))
      })
      .catch(() => {
        if (!cancelled) setText('')
      })

    return () => {
      cancelled = true
      unregister()
      // Rien ne doit se perdre en changeant de scène : on écrit ce qui est en attente.
      void autosaver.flush().finally(() => autosaver.dispose())
      saver.current = null
    }
  }, [nodeId])

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    setText(e.target.value)
    saver.current?.schedule(textToDocJson(e.target.value))
  }

  const commitTitle = (): void => {
    const clean = title.trim()
    if (node && clean !== node.title) void renameNode(nodeId, clean)
  }

  return (
    <div className="draft" data-testid="draft-editor">
      <p className="draft__notice">{t('draft.notice')}</p>
      <input
        className="draft__title"
        value={title}
        aria-label={t('draft.titleLabel')}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commitTitle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      {text === null ? (
        <p className="panel-empty">{t('draft.loading')}</p>
      ) : (
        <textarea
          className="draft__text"
          value={text}
          onChange={onChange}
          aria-label={t('draft.textLabel')}
          placeholder={t('draft.placeholder')}
          spellCheck={false}
          data-testid="draft-text"
        />
      )}
    </div>
  )
}
