import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { LIMITS } from '@shared/validation'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'

export interface LabelItem {
  id: number
  name: string
  color: string
}

interface Props {
  /** Clé i18n du préfixe : `<prefix>.title`, `.add`, `.deleteTitle`, `.deleteText`, `.usage`. */
  prefix: 'statusManager' | 'tagManager'
  items: readonly LabelItem[]
  /** Nombre d'éléments du plan qui utilisent chaque libellé. */
  usage: (id: number) => number
  onCreate: (input: { name: string; color: string }) => Promise<void>
  onUpdate: (id: number, patch: { name?: string; color?: string }) => Promise<void>
  onRemove: (id: number) => Promise<void>
  /** Si fourni, l'ordre est modifiable. */
  onReorder?: (ids: number[]) => Promise<void>
  onClose: () => void
}

const PALETTE = [
  '#9a8f80',
  '#6b8fb5',
  '#d19a3f',
  '#b5683d',
  '#7a9e6b',
  '#3d7a4a',
  '#8a5fb0',
  '#b04f6f'
]

/** Nom modifiable sur place : enregistré à la validation (Entrée ou sortie du champ). */
function NameInput({
  item,
  label,
  onCommit
}: {
  item: LabelItem
  label: string
  onCommit: (name: string) => void
}): React.JSX.Element {
  const [value, setValue] = useState(item.name)
  const commit = (): void => {
    const clean = value.trim()
    if (clean === '') setValue(item.name)
    else if (clean !== item.name) onCommit(clean)
  }
  return (
    <input
      className="field__input"
      value={value}
      maxLength={LIMITS.labelName}
      aria-label={label}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setValue(item.name)
      }}
    />
  )
}

/** Boîte de dialogue de gestion d'une liste personnalisable (statuts, étiquettes). */
export function LabelManager({
  prefix,
  items,
  usage,
  onCreate,
  onUpdate,
  onRemove,
  onReorder,
  onClose
}: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [color, setColor] = useState(PALETTE[items.length % PALETTE.length] ?? PALETTE[0]!)
  const [removing, setRemoving] = useState<LabelItem | null>(null)

  const add = async (): Promise<void> => {
    const clean = name.trim()
    if (clean === '') return
    await onCreate({ name: clean, color })
    setName('')
    setColor(PALETTE[(items.length + 1) % PALETTE.length] ?? PALETTE[0]!)
  }

  const move = (index: number, delta: number): void => {
    if (!onReorder) return
    const ids = items.map((i) => i.id)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    const [moved] = ids.splice(index, 1)
    if (moved !== undefined) ids.splice(target, 0, moved)
    void onReorder(ids)
  }

  return (
    <div className="modal__overlay" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="label-manager-title"
        data-testid={`${prefix}-dialog`}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !removing) {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id="label-manager-title" className="modal__title">
          {t(`${prefix}.title`)}
        </h2>
        <p className="modal__hint">{t(`${prefix}.hint`)}</p>

        <ul className="label-list">
          {items.map((item, index) => (
            <li key={item.id} className="label-list__row" data-testid={`label-row-${item.id}`}>
              <input
                type="color"
                className="label-list__color"
                value={item.color}
                aria-label={t('labels.color', { name: item.name })}
                onChange={(e) => void onUpdate(item.id, { color: e.target.value })}
              />
              <NameInput
                item={item}
                label={t('labels.name', { name: item.name })}
                onCommit={(next) => void onUpdate(item.id, { name: next })}
              />
              <span className="label-list__usage">
                {t(`${prefix}.usage`, { count: usage(item.id) })}
              </span>
              {onReorder && (
                <>
                  <button
                    type="button"
                    className="tool-btn"
                    disabled={index === 0}
                    aria-label={t('labels.moveUp', { name: item.name })}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    disabled={index === items.length - 1}
                    aria-label={t('labels.moveDown', { name: item.name })}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={14} aria-hidden="true" />
                  </button>
                </>
              )}
              <button
                type="button"
                className="tool-btn"
                aria-label={t('labels.delete', { name: item.name })}
                data-testid={`label-delete-${item.id}`}
                onClick={() => setRemoving(item)}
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
            type="color"
            className="label-list__color"
            value={color}
            aria-label={t('labels.newColor')}
            onChange={(e) => setColor(e.target.value)}
          />
          <input
            className="field__input"
            value={name}
            maxLength={LIMITS.labelName}
            placeholder={t(`${prefix}.newPlaceholder`)}
            aria-label={t(`${prefix}.newPlaceholder`)}
            data-testid="label-new-name"
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            className="btn"
            disabled={name.trim() === ''}
            data-testid="label-add"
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
          title={t(`${prefix}.deleteTitle`, { name: removing.name })}
          text={t(`${prefix}.deleteText`, { count: usage(removing.id) })}
          confirmLabel={t('common.delete')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const target = removing
            setRemoving(null)
            void onRemove(target.id)
          }}
        />
      )}
    </div>
  )
}
