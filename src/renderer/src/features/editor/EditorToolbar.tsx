import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import {
  Bold,
  Feather,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  SeparatorHorizontal,
  SlidersHorizontal,
  Sparkles,
  Underline,
  Undo2
} from 'lucide-react'
import { useShortcutLabel } from '@renderer/features/commands/use-shortcut-label'
import { useAiAssistStore } from '@renderer/store/ai-assist-store'
import { useAiStore } from '@renderer/store/ai-store'
import { DisplaySettings } from './DisplaySettings'

type BlockStyle = 'paragraph' | 'h1' | 'h2' | 'h3'

interface Props {
  editor: Editor | null
}

interface ButtonProps {
  label: string
  shortcut?: string
  testId: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}

function ToolButton({
  label,
  shortcut,
  testId,
  active,
  disabled,
  onClick,
  children
}: ButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={`tool-btn${active ? ' tool-btn--active' : ''}`}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      data-testid={testId}
      // Ne pas voler le focus : la sélection du texte doit rester intacte.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export function EditorToolbar({ editor }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const aiAvailable = useAiStore(
    (s) => s.state !== null && s.state.blocked === null && s.state.projectEnabled !== null
  )
  const openAssist = useAiAssistStore((s) => s.openFor)
  const rephraseKey = useShortcutLabel('ai-rephrase')
  const describeKey = useShortcutLabel('ai-describe')

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      underline: e?.isActive('underline') ?? false,
      blockquote: e?.isActive('blockquote') ?? false,
      bulletList: e?.isActive('bulletList') ?? false,
      orderedList: e?.isActive('orderedList') ?? false,
      block: (e?.isActive('heading', { level: 1 })
        ? 'h1'
        : e?.isActive('heading', { level: 2 })
          ? 'h2'
          : e?.isActive('heading', { level: 3 })
            ? 'h3'
            : 'paragraph') as BlockStyle,
      hasSelection: e ? !e.state.selection.empty : false,
      canUndo: e?.can().undo() ?? false,
      canRedo: e?.can().redo() ?? false
    })
  })

  const run = (fn: (e: Editor) => void): void => {
    if (editor) fn(editor)
  }

  const setBlock = (style: BlockStyle): void =>
    run((e) => {
      const chain = e.chain().focus()
      if (style === 'paragraph') chain.setParagraph().run()
      else chain.setHeading({ level: Number(style.slice(1)) as 1 | 2 | 3 }).run()
    })

  return (
    <div className="editor-toolbar" role="toolbar" aria-label={t('editor.toolbar.label')}>
      <ToolButton
        label={t('editor.toolbar.undo')}
        shortcut="Ctrl+Z"
        testId="tb-undo"
        disabled={!state?.canUndo}
        onClick={() => run((e) => e.chain().focus().undo().run())}
      >
        <Undo2 size={16} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={t('editor.toolbar.redo')}
        shortcut="Ctrl+Maj+Z"
        testId="tb-redo"
        disabled={!state?.canRedo}
        onClick={() => run((e) => e.chain().focus().redo().run())}
      >
        <Redo2 size={16} aria-hidden="true" />
      </ToolButton>

      <span className="editor-toolbar__sep" aria-hidden="true" />

      <select
        className="editor-toolbar__select"
        aria-label={t('editor.toolbar.blockStyle')}
        data-testid="tb-block"
        value={state?.block ?? 'paragraph'}
        onChange={(e) => setBlock(e.target.value as BlockStyle)}
      >
        <option value="paragraph">{t('editor.toolbar.paragraph')}</option>
        <option value="h1">{t('editor.toolbar.heading', { level: 1 })}</option>
        <option value="h2">{t('editor.toolbar.heading', { level: 2 })}</option>
        <option value="h3">{t('editor.toolbar.heading', { level: 3 })}</option>
      </select>

      <ToolButton
        label={t('editor.toolbar.bold')}
        shortcut="Ctrl+B"
        testId="tb-bold"
        active={state?.bold}
        onClick={() => run((e) => e.chain().focus().toggleBold().run())}
      >
        <Bold size={16} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={t('editor.toolbar.italic')}
        shortcut="Ctrl+I"
        testId="tb-italic"
        active={state?.italic}
        onClick={() => run((e) => e.chain().focus().toggleItalic().run())}
      >
        <Italic size={16} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={t('editor.toolbar.underline')}
        shortcut="Ctrl+U"
        testId="tb-underline"
        active={state?.underline}
        onClick={() => run((e) => e.chain().focus().toggleUnderline().run())}
      >
        <Underline size={16} aria-hidden="true" />
      </ToolButton>

      <span className="editor-toolbar__sep" aria-hidden="true" />

      <ToolButton
        label={t('editor.toolbar.quote')}
        shortcut="Ctrl+Maj+B"
        testId="tb-quote"
        active={state?.blockquote}
        onClick={() => run((e) => e.chain().focus().toggleBlockquote().run())}
      >
        <Quote size={16} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={t('editor.toolbar.bulletList')}
        shortcut="Ctrl+Maj+8"
        testId="tb-bullet"
        active={state?.bulletList}
        onClick={() => run((e) => e.chain().focus().toggleBulletList().run())}
      >
        <List size={16} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={t('editor.toolbar.orderedList')}
        shortcut="Ctrl+Maj+7"
        testId="tb-ordered"
        active={state?.orderedList}
        onClick={() => run((e) => e.chain().focus().toggleOrderedList().run())}
      >
        <ListOrdered size={16} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={t('editor.toolbar.sceneBreak')}
        shortcut="Ctrl+Alt+Entrée"
        testId="tb-scene-break"
        onClick={() => run((e) => e.chain().focus().setSceneBreak().run())}
      >
        <SeparatorHorizontal size={16} aria-hidden="true" />
      </ToolButton>

      {aiAvailable && (
        <>
          <span className="editor-toolbar__sep" aria-hidden="true" />
          <ToolButton
            label={t('editor.toolbar.aiRephrase')}
            shortcut={rephraseKey ?? undefined}
            testId="tb-ai-rephrase"
            disabled={!state?.hasSelection}
            onClick={() => openAssist('rephrase')}
          >
            <Sparkles size={16} aria-hidden="true" />
          </ToolButton>
          <ToolButton
            label={t('editor.toolbar.aiDescribe')}
            shortcut={describeKey ?? undefined}
            testId="tb-ai-describe"
            onClick={() => openAssist('describe')}
          >
            <Feather size={16} aria-hidden="true" />
          </ToolButton>
        </>
      )}

      <span className="editor-toolbar__spacer" />

      <div className="display-settings-anchor">
        <ToolButton
          label={t('editor.toolbar.display')}
          testId="tb-display"
          active={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
        </ToolButton>
        {settingsOpen && <DisplaySettings onClose={() => setSettingsOpen(false)} />}
      </div>
    </div>
  )
}
