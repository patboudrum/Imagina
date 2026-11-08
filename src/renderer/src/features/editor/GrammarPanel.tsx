import { useTranslation } from 'react-i18next'
import { AlertTriangle, BookOpen } from 'lucide-react'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useGrammarStore } from '@renderer/store/grammar-store'
import { getCurrentEditor } from './editor-bridge'
import { issueVisual, type LocatedIssue } from './grammar-blocks'
import './grammar.css'

const MAX_LISTED = 60

/** Place le curseur sur la remarque et rend la main à l'éditeur. */
function goTo(located: LocatedIssue): void {
  const editor = getCurrentEditor()
  if (!editor) return
  editor
    .chain()
    .focus()
    .setTextSelection({ from: located.from, to: located.to })
    .scrollIntoView()
    .run()
}

function applyFirstSuggestion(located: LocatedIssue): void {
  const editor = getCurrentEditor()
  const suggestion = located.issue.suggestions[0]
  if (!editor || suggestion === undefined) return
  const { state, view } = editor
  if (state.doc.textBetween(located.from, located.to, undefined, '\n') !== located.issue.text)
    return
  view.dispatch(state.tr.insertText(suggestion, located.from, located.to).scrollIntoView())
  view.focus()
}

/** Panneau « Correction » de l'inspecteur : réglages, remarques de la scène, dictionnaire. */
export function GrammarPanel(): React.JSX.Element {
  const { t } = useTranslation()
  const state = useGrammarStore((s) => s.state)
  const unavailable = useGrammarStore((s) => s.unavailable)
  const issues = useGrammarStore((s) => s.sceneIssues)
  const setGlobalEnabled = useGrammarStore((s) => s.setGlobalEnabled)
  const setProjectEnabled = useGrammarStore((s) => s.setProjectEnabled)
  const setDialogOpen = useGrammarStore((s) => s.setDialogOpen)
  const globalEnabled = useEditorSettings((s) => s.grammarEnabled)

  if (!state) return <p className="panel-empty">{t('grammar.panel.loading')}</p>

  const active = globalEnabled && state.projectEnabled
  const sorted = [...issues].sort((a, b) => a.from - b.from)

  return (
    <div className="grammar-panel" data-testid="grammar-panel">
      <label className="grammar-panel__toggle">
        <input
          type="checkbox"
          checked={globalEnabled}
          data-testid="grammar-global-toggle"
          onChange={(e) => setGlobalEnabled(e.target.checked)}
        />
        <span>{t('grammar.panel.global')}</span>
      </label>
      <label className="grammar-panel__toggle">
        <input
          type="checkbox"
          checked={state.projectEnabled}
          data-testid="grammar-project-toggle"
          onChange={(e) => void setProjectEnabled(e.target.checked)}
        />
        <span>{t('grammar.panel.project')}</span>
      </label>

      {unavailable && active && (
        <p className="grammar-panel__warning" role="alert" data-testid="grammar-unavailable">
          <AlertTriangle size={14} aria-hidden="true" /> {t('grammar.panel.unavailable')}
        </p>
      )}

      {!active ? (
        <p className="panel-empty" data-testid="grammar-off">
          {t('grammar.panel.off')}
        </p>
      ) : sorted.length === 0 ? (
        <p className="panel-empty" data-testid="grammar-none">
          {t('grammar.panel.none')}
        </p>
      ) : (
        <>
          <p className="grammar-panel__count" aria-live="polite" data-testid="grammar-count">
            {t('grammar.panel.count', { count: sorted.length })}
          </p>
          <ul className="grammar-list" data-testid="grammar-list">
            {sorted.slice(0, MAX_LISTED).map((located) => {
              const { issue } = located
              const visual = issueVisual(issue)
              const suggestion = issue.suggestions[0]
              return (
                <li key={`${located.from}-${issue.ruleId}`} className="grammar-list__row">
                  <button
                    type="button"
                    className="grammar-list__go"
                    onClick={() => goTo(located)}
                    data-testid="grammar-issue"
                  >
                    <span className={`grammar-badge grammar-badge--${visual}`}>
                      {t(`grammar.visual.${visual}`)}
                    </span>
                    <span className="grammar-list__text">« {issue.text} »</span>
                    <span className="grammar-list__msg">
                      {visual === 'spelling'
                        ? t('grammar.menu.unknownWord', { word: issue.text })
                        : issue.message}
                    </span>
                  </button>
                  {suggestion !== undefined && suggestion !== '' && (
                    <button
                      type="button"
                      className="btn btn--ghost grammar-list__fix"
                      onClick={() => applyFirstSuggestion(located)}
                      aria-label={t('grammar.panel.apply', { suggestion })}
                      title={t('grammar.panel.apply', { suggestion })}
                    >
                      {suggestion}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {sorted.length > MAX_LISTED && (
            <p className="panel-empty">
              {t('grammar.panel.more', { count: sorted.length - MAX_LISTED })}
            </p>
          )}
        </>
      )}

      <button
        type="button"
        className="btn grammar-panel__dictionary"
        onClick={() => setDialogOpen(true)}
        data-testid="grammar-open-dialog"
      >
        <BookOpen size={14} aria-hidden="true" /> {t('grammar.panel.dictionary')}
      </button>
    </div>
  )
}
