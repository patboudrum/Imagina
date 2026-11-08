import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Editor } from '@tiptap/core'
import { SPELLING_RULE_ID } from '@shared/grammar'
import { ContextMenu, type MenuItem } from '@renderer/components/ContextMenu'
import { api } from '@renderer/lib/api'
import { useGrammarStore } from '@renderer/store/grammar-store'
import type { IssueMenuRequest } from './grammar-extension'

const MAX_SUGGESTIONS = 6

interface Props {
  editor: Editor | null
  request: IssueMenuRequest
  onClose: () => void
}

/** Remplace le texte signalé par une suggestion (les marques de mise en forme sont conservées). */
function applyReplacement(
  editor: Editor,
  from: number,
  to: number,
  expected: string,
  text: string
) {
  if (editor.isDestroyed) return
  const { state, view } = editor
  // Le document a pu changer entre-temps : on ne remplace que le texte attendu.
  if (
    to > state.doc.content.size ||
    state.doc.textBetween(from, to, undefined, '\n') !== expected
  ) {
    return
  }
  view.dispatch(state.tr.insertText(text, from, to).scrollIntoView())
  view.focus()
}

/** Menu d'une remarque du correcteur : explication, suggestions, dictionnaire, ignorer. */
export function GrammarIssueMenu({ editor, request, onClose }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const { issue, from, to } = request.located
  const isSpelling = issue.kind === 'spelling' || issue.ruleId === SPELLING_RULE_ID
  const [spellingSuggestions, setSpellingSuggestions] = useState<string[] | null>(null)

  useEffect(() => {
    if (!isSpelling) return
    let cancelled = false
    void api()
      .grammar.suggest(issue.text)
      .then((result) => {
        if (!cancelled) setSpellingSuggestions(result.ok ? result.data : [])
      })
      .catch(() => {
        if (!cancelled) setSpellingSuggestions([])
      })
    return () => {
      cancelled = true
    }
  }, [isSpelling, issue.text])

  const suggestions = isSpelling ? spellingSuggestions : issue.suggestions

  const items = useMemo((): MenuItem[] => {
    const list: MenuItem[] = []
    if (suggestions === null) {
      list.push({
        id: 'suggestions-loading',
        label: t('grammar.menu.searching'),
        onSelect: () => undefined,
        disabled: true
      })
    } else if (suggestions.length === 0) {
      list.push({
        id: 'suggestions-none',
        label: t('grammar.menu.noSuggestion'),
        onSelect: () => undefined,
        disabled: true
      })
    } else {
      suggestions.slice(0, MAX_SUGGESTIONS).forEach((suggestion, index) => {
        list.push({
          id: `suggest-${index}`,
          label: suggestion === '' ? t('grammar.menu.removeText') : suggestion,
          onSelect: () => {
            if (editor) applyReplacement(editor, from, to, issue.text, suggestion)
          }
        })
      })
    }
    // Tant que les suggestions se chargent, seul « Recherche… » est affiché : le focus ira
    // ensuite à la première suggestion.
    if (suggestions === null) return list
    const store = useGrammarStore.getState()
    if (isSpelling) {
      list.push({
        id: 'add-word',
        label: t('grammar.menu.addWord', { word: issue.text }),
        separatorBefore: true,
        onSelect: () => void store.addWord(issue.text)
      })
    }
    list.push({
      id: 'ignore-once',
      label: t('grammar.menu.ignoreOnce'),
      separatorBefore: !isSpelling,
      onSelect: () => store.ignoreOccurrence(issue)
    })
    if (!isSpelling) {
      list.push({
        id: 'ignore-rule',
        label: t('grammar.menu.ignoreRule'),
        onSelect: () => void store.ignoreRule(issue.ruleId)
      })
    }
    return list
  }, [suggestions, isSpelling, issue, editor, from, to, t])

  const header = isSpelling
    ? t('grammar.menu.unknownWord', { word: issue.text })
    : issue.message || t('grammar.menu.genericMessage')

  return (
    <ContextMenu
      x={request.x}
      y={request.y}
      label={t('grammar.menu.label')}
      header={header}
      items={items}
      onClose={onClose}
    />
  )
}
