import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'
import { GRAMMAR_OPTIONS, MAX_DICTIONARY_WORD_LENGTH, effectiveOption } from '@shared/grammar'
import { useGrammarStore } from '@renderer/store/grammar-store'
import './grammar.css'

const GROUPS = ['typography', 'capitals', 'punctuation', 'words', 'grammar', 'style'] as const

/** Dictionnaire personnel, règles ignorées et catégories de contrôle du projet. */
export function GrammarDialog(): React.JSX.Element | null {
  const { t } = useTranslation()
  const open = useGrammarStore((s) => s.dialogOpen)
  const state = useGrammarStore((s) => s.state)
  const errorCode = useGrammarStore((s) => s.errorCode)
  const setOpen = useGrammarStore((s) => s.setDialogOpen)
  const addWord = useGrammarStore((s) => s.addWord)
  const removeWord = useGrammarStore((s) => s.removeWord)
  const reactivateRule = useGrammarStore((s) => s.reactivateRule)
  const setOptions = useGrammarStore((s) => s.setOptions)
  const [word, setWord] = useState('')

  if (!open || !state) return null

  const submit = async (): Promise<void> => {
    const clean = word.trim()
    if (clean === '') return
    if (await addWord(clean)) setWord('')
  }

  const toggleOption = (id: string, value: boolean): void => {
    void setOptions({ ...state.options, [id]: value })
  }

  return (
    <div className="modal__overlay" onMouseDown={() => setOpen(false)}>
      <div
        className="modal modal--wide grammar-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="grammar-dialog-title"
        data-testid="grammar-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            setOpen(false)
          }
        }}
      >
        <h2 id="grammar-dialog-title" className="modal__title">
          {t('grammar.dialog.title')}
        </h2>

        <section className="grammar-dialog__section">
          <h3 className="grammar-dialog__heading">{t('grammar.dialog.dictionary')}</h3>
          <p className="modal__hint">{t('grammar.dialog.dictionaryHint')}</p>
          <form
            className="grammar-dialog__add"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <input
              className="field__input"
              value={word}
              maxLength={MAX_DICTIONARY_WORD_LENGTH}
              placeholder={t('grammar.dialog.wordPlaceholder')}
              aria-label={t('grammar.dialog.wordPlaceholder')}
              data-testid="grammar-word-input"
              onChange={(e) => setWord(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn--primary"
              disabled={word.trim() === ''}
              data-testid="grammar-word-add"
            >
              {t('common.add')}
            </button>
          </form>
          {errorCode && (
            <p className="field__error" role="alert">
              {t(`errors.${errorCode}`, { defaultValue: t('errors.unknown') })}
            </p>
          )}
          {state.words.length === 0 ? (
            <p className="panel-empty" data-testid="grammar-words-empty">
              {t('grammar.dialog.noWords')}
            </p>
          ) : (
            <ul className="grammar-dialog__list" data-testid="grammar-words">
              {state.words.map((entry) => (
                <li key={entry.id} className="grammar-dialog__row">
                  <span className="grammar-dialog__word">{entry.word}</span>
                  {entry.source === 'world' && (
                    <span className="grammar-dialog__source">{t('grammar.dialog.fromWorld')}</span>
                  )}
                  <button
                    type="button"
                    className="tool-btn"
                    aria-label={t('grammar.dialog.removeWord', { word: entry.word })}
                    data-testid={`grammar-word-remove-${entry.id}`}
                    onClick={() => void removeWord(entry.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grammar-dialog__section">
          <h3 className="grammar-dialog__heading">{t('grammar.dialog.rules')}</h3>
          {state.ignoredRules.length === 0 ? (
            <p className="panel-empty" data-testid="grammar-rules-empty">
              {t('grammar.dialog.noRules')}
            </p>
          ) : (
            <ul className="grammar-dialog__list" data-testid="grammar-rules">
              {state.ignoredRules.map((rule) => (
                <li key={rule.ruleId} className="grammar-dialog__row">
                  <code className="grammar-dialog__word">{rule.ruleId}</code>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    data-testid="grammar-rule-reactivate"
                    onClick={() => void reactivateRule(rule.ruleId)}
                  >
                    {t('grammar.dialog.reactivate')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grammar-dialog__section">
          <h3 className="grammar-dialog__heading">{t('grammar.dialog.categories')}</h3>
          <p className="modal__hint">{t('grammar.dialog.categoriesHint')}</p>
          {GROUPS.map((group) => (
            <fieldset key={group} className="grammar-dialog__group">
              <legend>{t(`grammar.group.${group}`)}</legend>
              {GRAMMAR_OPTIONS.filter((o) => o.group === group).map((option) => (
                <label key={option.id} className="grammar-panel__toggle">
                  <input
                    type="checkbox"
                    checked={effectiveOption(state.options, option.id)}
                    data-testid={`grammar-option-${option.id}`}
                    onChange={(e) => toggleOption(option.id, e.target.checked)}
                  />
                  <span>{t(`grammar.option.${option.id}`)}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </section>

        <div className="modal__actions">
          <button
            type="button"
            className="btn btn--primary"
            data-testid="grammar-dialog-close"
            onClick={() => setOpen(false)}
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
