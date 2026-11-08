import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'
import type { CategoryKind } from '@shared/world'
import { useWorldStore } from '@renderer/store/world-store'
import { CategoryDialog } from './CategoryDialog'
import { EntitySheet } from './EntitySheet'
import { QuestionsDialog } from './QuestionsDialog'
import './world.css'

const NEW_KINDS: readonly CategoryKind[] = ['character', 'place', 'object']

/** Zone centrale du Monde : la fiche sélectionnée, ou un accueil qui propose d'en créer une. */
export function WorldStage(): React.JSX.Element {
  const { t } = useTranslation()
  const loaded = useWorldStore((s) => s.loaded)
  const categories = useWorldStore((s) => s.categories)
  const entities = useWorldStore((s) => s.entities)
  const selectedId = useWorldStore((s) => s.selectedId)
  const createEntity = useWorldStore((s) => s.createEntity)
  const categoryDialog = useWorldStore((s) => s.categoryDialog)
  const setCategoryDialog = useWorldStore((s) => s.setCategoryDialog)
  const questionsDialog = useWorldStore((s) => s.questionsDialog)
  const setQuestionsDialog = useWorldStore((s) => s.setQuestionsDialog)
  const questionsCategory = categories.find((c) => c.id === questionsDialog)
  const hasActive = entities.some((e) => !e.trashed)
  const selected = entities.find((e) => e.id === selectedId)

  return (
    <>
      <div className="world-stage" data-testid="world-stage">
        {!loaded ? (
          <p className="panel-empty">{t('world.loading')}</p>
        ) : selected && !selected.trashed ? (
          <EntitySheet key={selected.id} entityId={selected.id} />
        ) : selected?.trashed ? (
          <div className="empty-state" data-testid="world-trashed-notice">
            <h2 className="empty-state__title">
              {t('world.trash.selectedTitle', { name: selected.name })}
            </h2>
            <p className="empty-state__text">{t('world.trash.selectedText')}</p>
          </div>
        ) : (
          <div className="empty-state" data-testid="world-empty">
            <Globe size={44} strokeWidth={1.25} aria-hidden="true" />
            <h2 className="empty-state__title">
              {hasActive ? t('world.empty.pickTitle') : t('sections.monde.emptyTitle')}
            </h2>
            <p className="empty-state__text">
              {hasActive ? t('world.empty.pickText') : t('world.empty.text')}
            </p>
            <div className="empty-state__actions">
              {NEW_KINDS.map((kind) => {
                const category = categories.find((c) => c.kind === kind)
                if (!category) return null
                return (
                  <button
                    key={kind}
                    type="button"
                    className={`btn${kind === 'character' ? ' btn--primary' : ''}`}
                    data-testid={`world-quick-${kind}`}
                    onClick={() => void createEntity(category.id, t(`world.newName.${kind}`))}
                  >
                    {t(`world.quick.${kind}`)}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
      {categoryDialog !== null && (
        <CategoryDialog target={categoryDialog} onClose={() => setCategoryDialog(null)} />
      )}
      {questionsCategory && (
        <QuestionsDialog category={questionsCategory} onClose={() => setQuestionsDialog(null)} />
      )}
    </>
  )
}
