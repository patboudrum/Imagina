import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SlidersHorizontal, Trash2 } from 'lucide-react'
import {
  CHARACTER_ROLES,
  FIELD_TEMPLATES,
  WORLD_LIMITS,
  type CategoryKind,
  type EntityDetail,
  type EntityPatch,
  type EntitySummary,
  type FieldDef,
  type WorldCategory
} from '@shared/world'
import { api, unwrap } from '@renderer/lib/api'
import { useWorldStore } from '@renderer/store/world-store'
import { AliasEditor } from './AliasEditor'
import { AutosavedField } from './AutosavedField'
import { EntityImage } from './EntityImage'
import { CustomFieldsEditor, TimelineEditor } from './ListEditors'
import { Relations } from './Relations'

/** Ordre d'affichage des groupes de champs selon le type de catégorie. */
const GROUP_ORDER: Record<CategoryKind, readonly FieldDef['group'][]> = {
  character: ['details', 'description', 'psychology'],
  place: ['description'],
  object: ['description', 'details'],
  custom: ['description']
}

interface BodyProps {
  entity: EntitySummary
  category: WorldCategory
  detail: EntityDetail
}

function SheetBody({ entity, category, detail }: BodyProps): React.JSX.Element {
  const { t } = useTranslation()
  const entities = useWorldStore((s) => s.entities)
  const updateEntity = useWorldStore((s) => s.updateEntity)
  const trashEntity = useWorldStore((s) => s.trashEntity)
  const setQuestionsDialog = useWorldStore((s) => s.setQuestionsDialog)
  const nameFocus = useWorldStore((s) => s.nameFocusId === entity.id)
  const clearNameFocus = useCallback(() => useWorldStore.setState({ nameFocusId: null }), [])
  const scope = `entity-${entity.id}`
  const kind = category.kind

  const save = async (patch: EntityPatch): Promise<void> => {
    await updateEntity(entity.id, patch)
  }

  const label = (key: string): string => t([`world.field.${kind}.${key}`, `world.field.${key}`])

  const fieldsByGroup = useMemo(() => {
    const groups = new Map<FieldDef['group'], FieldDef[]>()
    for (const def of FIELD_TEMPLATES[kind]) {
      groups.set(def.group, [...(groups.get(def.group) ?? []), def])
    }
    return groups
  }, [kind])

  const parentChoices = entities.filter(
    (e) => e.categoryId === entity.categoryId && e.id !== entity.id && !e.trashed
  )
  const hierarchical = kind !== 'character'

  return (
    <article className="world-sheet" data-testid="entity-sheet" aria-label={entity.name}>
      <header className="world-sheet__head">
        <EntityImage entity={entity} />
        <div className="world-sheet__identity">
          <p className="world-sheet__category">
            <span className="color-dot" style={{ background: category.color }} aria-hidden="true" />
            {category.singular}
          </p>
          <AutosavedField
            scope={scope}
            value={entity.name}
            label={t('world.name')}
            maxLength={WORLD_LIMITS.name}
            required
            autoSelect={nameFocus}
            onAutoSelected={clearNameFocus}
            testId="entity-name"
            onSave={async (text) => {
              const name = text.trim()
              if (name !== '' && name !== entity.name) await save({ name })
            }}
          />
          <AutosavedField
            scope={scope}
            value={entity.summary}
            label={t(`world.summary.${kind}`)}
            maxLength={WORLD_LIMITS.summary}
            suggestions={kind === 'character' ? CHARACTER_ROLES : undefined}
            testId="entity-summary"
            onSave={(text) => save({ summary: text })}
          />
          <AliasEditor
            aliases={entity.aliases}
            name={entity.name}
            onChange={(aliases) => void save({ aliases }).catch(() => undefined)}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={entity.detect}
              data-testid="entity-detect"
              onChange={(e) => void save({ detect: e.target.checked }).catch(() => undefined)}
            />
            <span>{t('world.detect.label')}</span>
          </label>
          <p className="field__hint">{t('world.detect.hint')}</p>
          {hierarchical && parentChoices.length > 0 && (
            <div className="field">
              <label className="field__label" htmlFor="entity-parent">
                {t('world.parent.label')}
              </label>
              <select
                id="entity-parent"
                className="field__input"
                value={entity.parentId ?? ''}
                data-testid="entity-parent"
                onChange={(e) =>
                  void save({
                    parentId: e.target.value === '' ? null : Number(e.target.value)
                  }).catch(() => undefined)
                }
              >
                <option value="">{t('world.parent.none')}</option>
                {parentChoices.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn btn--ghost world-sheet__trash"
          data-testid="entity-trash"
          onClick={() => void trashEntity(entity.id)}
        >
          <Trash2 size={16} aria-hidden="true" /> {t('world.trash.move')}
        </button>
      </header>

      {GROUP_ORDER[kind].map((group) => {
        const defs = fieldsByGroup.get(group) ?? []
        if (defs.length === 0) return null
        return (
          <section key={group} className="world-sheet__section">
            <h3 className="world-sheet__heading">{t(`world.group.${group}`)}</h3>
            {defs.map((def) => (
              <AutosavedField
                key={def.key}
                scope={scope}
                value={detail.fields[def.key] ?? ''}
                label={label(def.key)}
                multiline={def.long}
                rows={def.long ? 3 : 1}
                maxLength={WORLD_LIMITS.fieldText}
                testId={`field-${def.key}`}
                onSave={(text) => save({ fields: { [def.key]: text } })}
              />
            ))}
          </section>
        )
      })}

      {(category.questions.length > 0 || kind === 'character') && (
        <section className="world-sheet__section" data-testid="questionnaire">
          <div className="world-sheet__sectionhead">
            <h3 className="world-sheet__heading">{t('world.questionnaire.title')}</h3>
            <button
              type="button"
              className="link-btn"
              data-testid="manage-questions"
              onClick={() => setQuestionsDialog(category.id)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" /> {t('world.questionnaire.manage')}
            </button>
          </div>
          {category.questions.length === 0 && (
            <p className="panel-empty">{t('world.questionnaire.empty')}</p>
          )}
          {category.questions.map((question) => (
            <AutosavedField
              key={question.id}
              scope={scope}
              value={detail.answers[question.id] ?? ''}
              label={question.label}
              multiline
              rows={2}
              maxLength={WORLD_LIMITS.answerText}
              testId={`answer-${question.id}`}
              onSave={(text) => save({ answers: { [question.id]: text } })}
            />
          ))}
        </section>
      )}

      <section className="world-sheet__section">
        <h3 className="world-sheet__heading">{t('world.custom.title')}</h3>
        <CustomFieldsEditor
          scope={scope}
          items={detail.custom}
          onSave={(custom) => save({ custom })}
        />
      </section>

      <section className="world-sheet__section">
        <h3 className="world-sheet__heading">{t('world.timeline.title')}</h3>
        <TimelineEditor
          scope={scope}
          items={detail.timeline}
          onSave={(timeline) => save({ timeline })}
        />
      </section>

      <section className="world-sheet__section">
        <h3 className="world-sheet__heading">{t('world.relations.title')}</h3>
        <Relations entityId={entity.id} />
      </section>

      <section className="world-sheet__section">
        <h3 className="world-sheet__heading">{t('world.notes.title')}</h3>
        <AutosavedField
          scope={scope}
          value={detail.notes}
          label={t('world.notes.label')}
          multiline
          rows={5}
          maxLength={WORLD_LIMITS.notes}
          testId="entity-notes"
          onSave={(text) => save({ notes: text })}
        />
      </section>
    </article>
  )
}

/**
 * Fiche d'une entité du Monde. Le contenu est lu à l'ouverture : tant qu'il n'est pas lu, aucun
 * champ modifiable n'est affiché (une saisie dans un champ vide écraserait le texte réel).
 */
export function EntitySheet({ entityId }: { entityId: number }): React.JSX.Element | null {
  const { t } = useTranslation()
  const entity = useWorldStore((s) => s.entities.find((e) => e.id === entityId))
  const category = useWorldStore((s) =>
    s.categories.find((c) => c.id === s.entities.find((e) => e.id === entityId)?.categoryId)
  )
  const [loaded, setLoaded] = useState<{ id: number; detail: EntityDetail } | null>(null)
  const [failedId, setFailedId] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    void api()
      .world.get(entityId)
      .then((result) => {
        if (!cancelled) setLoaded({ id: entityId, detail: unwrap(result) })
      })
      .catch(() => {
        if (!cancelled) setFailedId(entityId)
      })
    return () => {
      cancelled = true
    }
  }, [entityId, attempt])

  if (!entity || !category) return null
  if (failedId === entityId && loaded?.id !== entityId) {
    return (
      <div className="world-sheet world-sheet--message" role="alert">
        <p>{t('world.loadFailed')}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setFailedId(null)
            setAttempt((n) => n + 1)
          }}
        >
          {t('editor.retry')}
        </button>
      </div>
    )
  }
  if (loaded?.id !== entityId) {
    return (
      <div className="world-sheet world-sheet--message">
        <p className="panel-empty">{t('world.loading')}</p>
      </div>
    )
  }
  return <SheetBody key={entity.id} entity={entity} category={category} detail={loaded.detail} />
}
