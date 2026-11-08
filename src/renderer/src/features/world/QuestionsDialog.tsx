import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { WORLD_LIMITS, type Question, type WorldCategory } from '@shared/world'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { useWorldStore } from '@renderer/store/world-store'

/** Question modifiable sur place : enregistrée à la validation. */
function QuestionInput({
  question,
  onCommit
}: {
  question: Question
  onCommit: (label: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [value, setValue] = useState(question.label)
  return (
    <input
      className="field__input"
      value={value}
      maxLength={WORLD_LIMITS.questionLabel}
      aria-label={t('world.questions.edit', { label: question.label })}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        const clean = value.trim()
        if (clean === '') setValue(question.label)
        else if (clean !== question.label) onCommit(clean)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setValue(question.label)
      }}
    />
  )
}

/** Questionnaire d'une catégorie : questions prédéfinies, modifiables, à ajouter ou retirer. */
export function QuestionsDialog({
  category,
  onClose
}: {
  category: WorldCategory
  onClose: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const updateCategory = useWorldStore((s) => s.updateCategory)
  const [draft, setDraft] = useState('')
  const [removing, setRemoving] = useState<Question | null>(null)
  const questions = category.questions

  const save = (next: Question[]): Promise<boolean> =>
    updateCategory(category.id, { questions: next })

  const add = async (): Promise<void> => {
    const label = draft.trim()
    if (label === '') return
    const next = Math.max(0, ...questions.map((q) => Number(q.id.slice(1)))) + 1
    if (await save([...questions, { id: `q${next}`, label }])) setDraft('')
  }

  const move = (index: number, delta: number): void => {
    const target = index + delta
    if (target < 0 || target >= questions.length) return
    const next = [...questions]
    const [moved] = next.splice(index, 1)
    if (moved) next.splice(target, 0, moved)
    void save(next)
  }

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <div
        className="modal modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="questions-title"
        data-testid="questions-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !removing) {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id="questions-title" className="modal__title">
          {t('world.questions.title', { category: category.name })}
        </h2>
        <p className="modal__hint">{t('world.questions.hint')}</p>

        <ul className="label-list">
          {questions.map((question, index) => (
            <li key={question.id} className="label-list__row">
              <QuestionInput
                question={question}
                onCommit={(label) =>
                  void save(questions.map((q) => (q.id === question.id ? { ...q, label } : q)))
                }
              />
              <button
                type="button"
                className="tool-btn"
                disabled={index === 0}
                aria-label={t('world.questions.up', { label: question.label })}
                onClick={() => move(index, -1)}
              >
                <ArrowUp size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="tool-btn"
                disabled={index === questions.length - 1}
                aria-label={t('world.questions.down', { label: question.label })}
                onClick={() => move(index, 1)}
              >
                <ArrowDown size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="tool-btn"
                aria-label={t('world.questions.delete', { label: question.label })}
                onClick={() => setRemoving(question)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>

        <form
          className="label-list__add"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input
            className="field__input"
            value={draft}
            maxLength={WORLD_LIMITS.questionLabel}
            placeholder={t('world.questions.newPlaceholder')}
            aria-label={t('world.questions.newPlaceholder')}
            data-testid="question-new"
            disabled={questions.length >= WORLD_LIMITS.maxQuestions}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button
            type="submit"
            className="btn"
            disabled={draft.trim() === ''}
            data-testid="question-add"
          >
            {t('common.add')}
          </button>
        </form>

        <div className="modal__actions">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>

      {removing && (
        <ConfirmDialog
          danger
          title={t('world.questions.deleteTitle')}
          text={t('world.questions.deleteText', { label: removing.label })}
          confirmLabel={t('common.delete')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const target = removing
            setRemoving(null)
            void save(questions.filter((q) => q.id !== target.id))
          }}
        />
      )}
    </div>
  )
}
