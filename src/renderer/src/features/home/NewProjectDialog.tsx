import { useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { NewProjectInput, ProjectKind } from '@shared/project'
import { LIMITS } from '@shared/validation'
import { useProjectStore } from '@renderer/store/project-store'
import '../project/project.css'

interface Props {
  onClose: () => void
}

/** Boîte de dialogue de création d'un projet (titre, auteur, genre, type, synopsis, objectif). */
export function NewProjectDialog({ onClose }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const createProject = useProjectStore((s) => s.createProject)
  const busy = useProjectStore((s) => s.busy)

  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [genre, setGenre] = useState('')
  const [kind, setKind] = useState<ProjectKind>('novel')
  const [synopsis, setSynopsis] = useState('')
  const [goal, setGoal] = useState('')

  const goalNumber = goal.trim() === '' ? null : Number(goal)
  const goalValid =
    goalNumber === null ||
    (Number.isInteger(goalNumber) && goalNumber >= 0 && goalNumber <= LIMITS.wordGoal)
  const canSubmit = title.trim().length > 0 && goalValid && !busy

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!canSubmit) return
    const input: NewProjectInput = {
      title: title.trim(),
      author: author.trim(),
      genre: genre.trim(),
      kind,
      synopsis: synopsis.trim(),
      wordGoal: goalNumber
    }
    // La boîte de dialogue native de choix du dossier s'ouvre côté processus principal.
    const created = await createProject(input)
    if (created) onClose()
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-project-title"
        data-testid="new-project-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        onSubmit={(e) => void submit(e)}
      >
        <h2 id="new-project-title" className="modal__title">
          {t('newProject.title')}
        </h2>

        <label className="field">
          <span className="field__label">{t('newProject.fieldTitle')}</span>
          <input
            autoFocus
            required
            className="field__input"
            value={title}
            maxLength={LIMITS.title}
            data-testid="field-title"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <fieldset className="field field--inline">
          <legend className="field__label">{t('newProject.fieldKind')}</legend>
          <label className="radio">
            <input
              type="radio"
              name="kind"
              checked={kind === 'novel'}
              onChange={() => setKind('novel')}
            />
            {t('newProject.kindNovel')}
          </label>
          <label className="radio">
            <input
              type="radio"
              name="kind"
              checked={kind === 'short_story'}
              onChange={() => setKind('short_story')}
            />
            {t('newProject.kindShortStory')}
          </label>
        </fieldset>

        <div className="field-row">
          <label className="field">
            <span className="field__label">{t('newProject.fieldAuthor')}</span>
            <input
              className="field__input"
              value={author}
              maxLength={LIMITS.author}
              onChange={(e) => setAuthor(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field__label">{t('newProject.fieldGenre')}</span>
            <input
              className="field__input"
              value={genre}
              maxLength={LIMITS.genre}
              onChange={(e) => setGenre(e.target.value)}
            />
          </label>
        </div>

        <label className="field">
          <span className="field__label">{t('newProject.fieldSynopsis')}</span>
          <textarea
            className="field__input field__input--area"
            rows={3}
            value={synopsis}
            maxLength={LIMITS.synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field__label">{t('newProject.fieldGoal')}</span>
          <input
            className="field__input"
            inputMode="numeric"
            value={goal}
            aria-invalid={!goalValid}
            placeholder={t('newProject.goalPlaceholder')}
            onChange={(e) => setGoal(e.target.value)}
          />
          {!goalValid && <span className="field__error">{t('newProject.goalInvalid')}</span>}
        </label>

        <p className="modal__hint">{t('newProject.folderHint')}</p>

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={!canSubmit}
            data-testid="create-project-submit"
          >
            {t('newProject.submit')}
          </button>
        </div>
      </form>
    </div>
  )
}
