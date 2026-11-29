import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EditorContent, useEditor } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { AlertTriangle } from 'lucide-react'
import {
  countChars,
  countCharsNoSpaces,
  countWords,
  docToPlainText,
  readingMinutes
} from '@shared/prosemirror-text'
import { api, unwrap } from '@renderer/lib/api'
import { Autosaver } from '@renderer/lib/autosave'
import { editorCssVars, editorThemeAttr } from '@renderer/lib/editor-settings'
import { registerFlush } from '@renderer/lib/flush-registry'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useUiStore } from '@renderer/store/ui-store'
import { useEditorStore } from '@renderer/store/editor-store'
import { useGrammarStore } from '@renderer/store/grammar-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useWorldStore } from '@renderer/store/world-store'
import { matchMentionCandidates } from '@shared/world'
import { clearCurrentEditor, setCurrentEditor } from './editor-bridge'
import { EditorToolbar } from './EditorToolbar'
import { createEditorExtensions } from './extensions'
import type { IssueMenuRequest } from './grammar-extension'
import { GrammarIssueMenu } from './GrammarIssueMenu'
import type { MentionSuggestion } from './mention-extension'
import { MentionMenu } from './MentionMenu'
import { loadSceneDoc, type LoadedSceneDoc } from './scene-doc'
import { findRevealRange } from './reveal-range'
import { SceneStats } from './SceneStats'
import './editor.css'

/** Intervalle minimal entre deux sérialisations du document pendant la frappe. */
const EMIT_INTERVAL_MS = 150

interface Props {
  nodeId: number
}

/**
 * Vrai si l'utilisateur est en train de saisir dans un champ hors de l'éditeur (renommage dans le
 * plan, recherche, titre…). L'éditeur d'une scène est créé de façon asynchrone après la sélection :
 * s'il prenait alors le focus sans regarder, un renommage lancé entre-temps (F2) perdrait le focus,
 * se validerait et disparaîtrait avant que l'on ait pu écrire.
 */
function isTypingElsewhere(): boolean {
  const active = document.activeElement
  return (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement
  )
}

/**
 * Charge la scène puis monte l'éditeur. En cas d'échec de lecture on n'ouvre JAMAIS une page
 * vide modifiable : la prochaine frappe écraserait le texte réel.
 */
export function SceneEditor({ nodeId }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [loaded, setLoaded] = useState<LoadedSceneDoc | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    void api()
      .nodes.get(nodeId)
      .then((result) => {
        if (!cancelled) setLoaded(loadSceneDoc(unwrap(result).contentJson))
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [nodeId, attempt])

  if (failed) {
    return (
      <div className="scene-editor scene-editor--message" role="alert">
        <p>{t('editor.loadFailed')}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
        >
          {t('editor.retry')}
        </button>
      </div>
    )
  }
  if (!loaded) {
    return (
      <div className="scene-editor scene-editor--message">
        <p className="panel-empty">{t('editor.loading')}</p>
      </div>
    )
  }
  return <EditorSurface key={nodeId} nodeId={nodeId} loaded={loaded} />
}

/** Sélectionne l'occurrence demandée par la recherche, si elle concerne cette scène (traitée une fois). */
function revealSearchHit(editor: Editor, nodeId: number): void {
  const request = useSearchStore.getState().reveal
  if (!request || request.nodeId !== nodeId) return
  const range = findRevealRange(editor.state.doc, request.block, request.start, request.end)
  if (range) editor.chain().focus().setTextSelection(range).scrollIntoView().run()
  useSearchStore.getState().clearReveal(request.nonce)
}

interface SurfaceProps {
  nodeId: number
  loaded: LoadedSceneDoc
}

function EditorSurface({ nodeId, loaded }: SurfaceProps): React.JSX.Element {
  const { t } = useTranslation()
  const node = useProjectStore((s) => s.nodes.find((n) => n.id === nodeId))
  const renameNode = useProjectStore((s) => s.renameNode)
  const setStats = useEditorStore((s) => s.setStats)
  const settings = useEditorSettings()
  const focusMode = useUiStore((s) => s.focusMode)
  const focusLevel = useFocusSettings((s) => s.focusLevel)
  const typewriter = useFocusSettings((s) => s.typewriter)
  const [title, setTitle] = useState(node?.title ?? '')
  const [degraded, setDegraded] = useState(loaded.degraded)
  const [issueMenu, setIssueMenu] = useState<IssueMenuRequest | null>(null)
  const [suggestion, setSuggestion] = useState<MentionSuggestion | null>(null)

  const saver = useRef<Autosaver | null>(null)
  const emitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const editorRef = useRef<Editor | null>(null)

  /** Calcule et publie les compteurs en direct à partir du document sérialisé. */
  const publishStats = useCallback(
    (json: string): void => {
      const text = docToPlainText(json)
      const words = countWords(text)
      setStats({
        nodeId,
        words,
        chars: countChars(text),
        charsNoSpaces: countCharsNoSpaces(text),
        readingMinutes: readingMinutes(words)
      })
    },
    [nodeId, setStats]
  )

  /** Sérialise le document, programme son enregistrement et met les compteurs à jour. */
  const emit = useCallback(
    (editor: Editor): void => {
      if (editor.isDestroyed) return
      const json = JSON.stringify(editor.getJSON())
      saver.current?.schedule(json)
      publishStats(json)
    },
    [publishStats]
  )

  /** Exécute tout de suite l'émission différée, s'il y en a une. */
  const emitNow = useCallback((): void => {
    if (emitTimer.current === null) return
    clearTimeout(emitTimer.current)
    emitTimer.current = null
    if (editorRef.current) emit(editorRef.current)
  }, [emit])

  const editor = useEditor({
    extensions: createEditorExtensions({
      placeholder: t('editor.placeholder'),
      isFrenchTypographyEnabled: () => useEditorSettings.getState().frenchTypography,
      grammar: {
        isActive: () => useGrammarStore.getState().isActive(),
        check: async (items) => unwrap(await api().grammar.check(items)),
        getEpoch: () => useGrammarStore.getState().state?.epoch ?? 0,
        setEpoch: (epoch) => useGrammarStore.getState().setEpoch(epoch),
        isIgnored: (issue) => useGrammarStore.getState().isIgnored(issue),
        onIssues: (issues) => useGrammarStore.getState().setSceneIssues(issues),
        onUnavailable: (unavailable) => useGrammarStore.getState().setUnavailable(unavailable),
        onMenu: setIssueMenu
      },
      mention: {
        getCandidates: (query) => matchMentionCandidates(useWorldStore.getState().entities, query),
        isKnown: (entityId) =>
          useWorldStore.getState().entities.some((e) => e.id === entityId && !e.trashed),
        onOpen: (entityId) => useWorldStore.getState().openEntity(entityId),
        onSuggest: setSuggestion,
        linkTitle: t('world.mention.linkTitle')
      },
      focus: {
        getLevel: () =>
          useUiStore.getState().focusMode ? useFocusSettings.getState().focusLevel : 'off',
        isTypewriter: () =>
          useUiStore.getState().focusMode && useFocusSettings.getState().typewriter
      }
    }),
    content: loaded.doc,
    // Le focus est pris dans onCreate (voir isTypingElsewhere) : l'option « autofocus » le prendrait
    // même à un champ de renommage ou de recherche déjà actif.
    autofocus: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('editor.textLabel'),
        lang: 'fr',
        spellcheck: 'false',
        'data-testid': 'editor-content'
      }
    },
    onCreate: ({ editor: created }) => {
      editorRef.current = created
      if (!isTypingElsewhere()) created.commands.focus('end')
      publishStats(JSON.stringify(created.getJSON()))
      revealSearchHit(created, nodeId)
    },
    onUpdate: ({ editor: updated }) => {
      editorRef.current = updated
      emitTimer.current ??= setTimeout(() => {
        emitTimer.current = null
        emit(updated)
      }, EMIT_INTERVAL_MS)
    }
  })

  // L'éditeur affiché est celui que retrouvent la palette, les raccourcis et l'assistant IA. Il est
  // inscrit d'après l'instance rendue (et non à sa création) : en développement, React monte puis
  // remonte les composants (StrictMode) et deux instances peuvent exister l'une après l'autre ; on
  // ne retire la référence que si elle désigne encore celle-ci.
  useEffect(() => {
    if (!editor) return
    setCurrentEditor(editor)
    return () => clearCurrentEditor(editor)
  }, [editor])

  // Un résultat de recherche demande d'afficher une occurrence : on la sélectionne. Un éditeur qui
  // vient d'être monté se positionne lui-même en fin de texte juste après sa création : la demande
  // est alors traitée dans `onCreate`, qui passe après.
  const reveal = useSearchStore((s) => s.reveal)
  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isInitialized) revealSearchHit(editor, nodeId)
  }, [editor, reveal, nodeId])

  // Entrée / sortie du mode sans distraction ou changement de focus : l'éditeur redessine ses
  // estompages (transaction sans modification du texte, donc sans enregistrement) et, en mode
  // machine à écrire, recentre la ligne courante. Le curseur reste là où il était.
  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.isInitialized) return
    const tr = editor.state.tr
    if (focusMode && typewriter) tr.scrollIntoView()
    editor.view.dispatch(tr)
    if (focusMode && !editor.isFocused) editor.commands.focus()
  }, [editor, focusMode, focusLevel, typewriter])

  // Enregistrement automatique de CETTE scène (même mécanique qu'en phase 2).
  useEffect(() => {
    const autosaver = new Autosaver({
      save: async (contentJson) => {
        const result = unwrap(await api().nodes.saveContent({ id: nodeId, contentJson }))
        useProjectStore.getState().applySaved(result)
      },
      onStatus: (status) => useProjectStore.getState().setSaveStatus(status)
    })
    saver.current = autosaver
    // (Ré)affiche les compteurs : le nettoyage ci-dessous les efface au démontage.
    if (editorRef.current && !editorRef.current.isDestroyed) {
      publishStats(JSON.stringify(editorRef.current.getJSON()))
    }
    const unregister = registerFlush(async () => {
      emitNow()
      await autosaver.flush()
    })

    return () => {
      unregister()
      // Rien ne doit se perdre en changeant de scène : on écrit ce qui est en attente.
      emitNow()
      void autosaver.flush().finally(() => autosaver.dispose())
      saver.current = null
      setStats(null)
    }
  }, [nodeId, emitNow, publishStats, setStats])

  const commitTitle = (): void => {
    const clean = title.trim()
    if (node && clean !== node.title) void renameNode(nodeId, clean)
  }

  return (
    <div
      className="scene-editor"
      style={editorCssVars(settings)}
      data-indent={settings.paragraphIndent > 0}
      data-focus={focusMode}
      data-focus-level={focusMode && focusLevel !== 'off' ? focusLevel : undefined}
      data-typewriter={focusMode && typewriter}
      data-testid="scene-editor"
    >
      {!focusMode && <EditorToolbar editor={editor} />}
      <div
        className="scene-editor__scroll"
        data-editor-theme={editorThemeAttr(settings)}
        onMouseDown={(e) => {
          // Un clic dans la marge ou sous le texte place le curseur à la fin.
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset['pad'] === '1') {
            e.preventDefault()
            editor?.commands.focus('end')
          }
        }}
      >
        <div className="scene-editor__column" data-pad="1">
          <input
            className="scene-editor__title"
            value={title}
            aria-label={t('editor.titleLabel')}
            data-testid="scene-title"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                editor?.commands.focus('start')
              }
            }}
          />
          {degraded && (
            <div className="banner banner--warning" role="alert" data-testid="degraded-banner">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{t('editor.degraded')}</span>
              <button type="button" className="banner__close" onClick={() => setDegraded(false)}>
                {t('common.close')}
              </button>
            </div>
          )}
          <EditorContent editor={editor} className="scene-editor__content" />
        </div>
      </div>
      {!focusMode && <SceneStats />}
      {suggestion && <MentionMenu suggestion={suggestion} />}
      {issueMenu && (
        <GrammarIssueMenu editor={editor} request={issueMenu} onClose={() => setIssueMenu(null)} />
      )}
    </div>
  )
}
