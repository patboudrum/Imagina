import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react'
import { WORLD_LIMITS, type EntityRelation } from '@shared/world'
import { useWorldStore } from '@renderer/store/world-store'

/** Libellé d'une relation, modifiable sur place (enregistré à la validation). */
function LabelInput({
  relation,
  ariaLabel
}: {
  relation: EntityRelation
  ariaLabel: string
}): React.JSX.Element {
  const updateRelation = useWorldStore((s) => s.updateRelation)
  const [value, setValue] = useState(relation.label)
  const commit = (): void => {
    const clean = value.trim()
    if (clean !== relation.label) void updateRelation(relation.id, clean)
  }
  return (
    <input
      className="field__input"
      value={value}
      maxLength={WORLD_LIMITS.relationLabel}
      aria-label={ariaLabel}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setValue(relation.label)
      }}
    />
  )
}

/** Relations d'une fiche avec les autres (dans les deux sens), ajout et retrait. */
export function Relations({ entityId }: { entityId: number }): React.JSX.Element {
  const { t } = useTranslation()
  const entities = useWorldStore((s) => s.entities)
  const categories = useWorldStore((s) => s.categories)
  const relations = useWorldStore((s) => s.relations)
  const addRelation = useWorldStore((s) => s.addRelation)
  const removeRelation = useWorldStore((s) => s.removeRelation)
  const openEntity = useWorldStore((s) => s.openEntity)
  const [target, setTarget] = useState('')
  const [label, setLabel] = useState('')

  const mine = relations.filter((r) => r.fromId === entityId || r.toId === entityId)
  const byId = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities])
  const choices = useMemo(
    () => entities.filter((e) => !e.trashed && e.id !== entityId),
    [entities, entityId]
  )

  const add = async (): Promise<void> => {
    if (target === '') return
    const ok = await addRelation(entityId, Number(target), label.trim())
    if (ok) {
      setTarget('')
      setLabel('')
    }
  }

  return (
    <div className="relations" data-testid="relations">
      {mine.length === 0 && <p className="panel-empty">{t('world.relations.empty')}</p>}
      <ul className="relations__list">
        {mine.map((relation) => {
          const outgoing = relation.fromId === entityId
          const other = byId.get(outgoing ? relation.toId : relation.fromId)
          if (!other) return null
          return (
            <li key={relation.id} className="relations__row" data-testid="relation-row">
              <span
                className="relations__dir"
                title={outgoing ? t('world.relations.outgoing') : t('world.relations.incoming')}
              >
                {outgoing ? (
                  <ArrowRight size={14} aria-label={t('world.relations.outgoing')} />
                ) : (
                  <ArrowLeft size={14} aria-label={t('world.relations.incoming')} />
                )}
              </span>
              <button type="button" className="link-btn" onClick={() => openEntity(other.id)}>
                {other.name}
                {other.trashed ? ` ${t('world.relations.inTrash')}` : ''}
              </button>
              <LabelInput
                relation={relation}
                ariaLabel={t('world.relations.labelOf', { name: other.name })}
              />
              <button
                type="button"
                className="tool-btn"
                aria-label={t('world.relations.remove', { name: other.name })}
                onClick={() => void removeRelation(relation.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>

      {choices.length > 0 && (
        <form
          className="relations__add"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <select
            className="field__input"
            value={target}
            aria-label={t('world.relations.target')}
            data-testid="relation-target"
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">{t('world.relations.choose')}</option>
            {categories.map((category) => {
              const inCategory = choices.filter((e) => e.categoryId === category.id)
              if (inCategory.length === 0) return null
              return (
                <optgroup key={category.id} label={category.name}>
                  {inCategory.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
          <input
            className="field__input"
            value={label}
            maxLength={WORLD_LIMITS.relationLabel}
            placeholder={t('world.relations.labelPlaceholder')}
            aria-label={t('world.relations.label')}
            data-testid="relation-label"
            onChange={(e) => setLabel(e.target.value)}
          />
          <button type="submit" className="btn" disabled={target === ''} data-testid="relation-add">
            {t('common.add')}
          </button>
        </form>
      )}
    </div>
  )
}
