import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WORLD_LIMITS } from '@shared/world'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { useWorldStore } from '@renderer/store/world-store'

const PALETTE = [
  '#b5683d',
  '#6b8fb5',
  '#7a9e6b',
  '#8a5fb0',
  '#d19a3f',
  '#b04f6f',
  '#3d7a4a',
  '#9a8f80'
]

/** Création ou modification d'une catégorie de fiches (créatures, organisations, magie…). */
export function CategoryDialog({
  target,
  onClose
}: {
  /** Identifiant de la catégorie à modifier, ou `'new'`. */
  target: number | 'new'
  onClose: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const categories = useWorldStore((s) => s.categories)
  const entities = useWorldStore((s) => s.entities)
  const createCategory = useWorldStore((s) => s.createCategory)
  const updateCategory = useWorldStore((s) => s.updateCategory)
  const removeCategory = useWorldStore((s) => s.removeCategory)
  const setQuestionsDialog = useWorldStore((s) => s.setQuestionsDialog)
  const existing = target === 'new' ? null : (categories.find((c) => c.id === target) ?? null)

  const [name, setName] = useState(existing?.name ?? '')
  const [singular, setSingular] = useState(existing?.singular ?? '')
  const [color, setColor] = useState(
    existing?.color ?? PALETTE[categories.length % PALETTE.length]!
  )
  const [removing, setRemoving] = useState(false)

  const used = existing ? entities.filter((e) => e.categoryId === existing.id).length : 0
  const canSave = name.trim() !== ''

  const save = async (): Promise<void> => {
    if (!canSave) return
    const ok = existing
      ? await updateCategory(existing.id, {
          name: name.trim(),
          singular: singular.trim() || name.trim(),
          color
        })
      : (await createCategory(name.trim(), singular.trim() || name.trim(), color)) !== null
    if (ok) onClose()
  }

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-title"
        data-testid="category-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !removing) {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id="category-title" className="modal__title">
          {existing
            ? t('world.category.editTitle', { name: existing.name })
            : t('world.category.newTitle')}
        </h2>
        <p className="modal__hint">{t('world.category.hint')}</p>

        <div className="field">
          <label className="field__label" htmlFor="category-name">
            {t('world.category.name')}
          </label>
          <input
            id="category-name"
            className="field__input"
            value={name}
            maxLength={WORLD_LIMITS.categoryName}
            placeholder={t('world.category.namePlaceholder')}
            data-testid="category-name"
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="category-singular">
            {t('world.category.singular')}
          </label>
          <input
            id="category-singular"
            className="field__input"
            value={singular}
            maxLength={WORLD_LIMITS.categoryName}
            placeholder={t('world.category.singularPlaceholder')}
            onChange={(e) => setSingular(e.target.value)}
          />
        </div>
        <div className="field field--inline">
          <label className="field__label" htmlFor="category-color">
            {t('world.category.color')}
          </label>
          <input
            id="category-color"
            type="color"
            className="label-list__color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </div>

        {existing && (
          <div className="category-extra">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setQuestionsDialog(existing.id)
                onClose()
              }}
            >
              {t('world.category.questions', { count: existing.questions.length })}
            </button>
            {existing.kind === 'custom' && (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={used > 0}
                title={used > 0 ? t('world.category.deleteBlocked') : undefined}
                data-testid="category-delete"
                onClick={() => setRemoving(true)}
              >
                {t('world.category.delete')}
              </button>
            )}
          </div>
        )}
        {existing && existing.kind === 'custom' && used > 0 && (
          <p className="modal__hint">{t('world.category.deleteBlocked')}</p>
        )}

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={!canSave}
            data-testid="category-save"
          >
            {existing ? t('common.save') : t('common.create')}
          </button>
        </div>
      </form>

      {removing && existing && (
        <ConfirmDialog
          danger
          title={t('world.category.deleteTitle', { name: existing.name })}
          text={t('world.category.deleteText')}
          confirmLabel={t('common.delete')}
          onCancel={() => setRemoving(false)}
          onConfirm={() => {
            setRemoving(false)
            void removeCategory(existing.id).then((ok) => {
              if (ok) onClose()
            })
          }}
        />
      )}
    </div>
  )
}
