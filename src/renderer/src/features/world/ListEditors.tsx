import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Trash2 } from 'lucide-react'
import { WORLD_LIMITS, type CustomField, type TimelineEvent } from '@shared/world'
import { useAutosaved } from './use-autosaved'

interface CustomProps {
  scope: string
  items: CustomField[]
  onSave: (items: CustomField[]) => Promise<void>
}

/** Champs personnalisés d'une fiche : un titre et un texte, à volonté. */
export function CustomFieldsEditor({ scope, items, onSave }: CustomProps): React.JSX.Element {
  const { t } = useTranslation()
  const [rows, setRows] = useState(items)
  const { schedule } = useAutosaved<CustomField[]>(scope, onSave)

  const update = (next: CustomField[]): void => {
    setRows(next)
    schedule(next)
  }

  return (
    <div className="list-editor" data-testid="custom-fields">
      {rows.map((row, i) => (
        <div key={i} className="list-editor__row">
          <input
            className="field__input list-editor__label"
            value={row.label}
            maxLength={WORLD_LIMITS.customLabel}
            placeholder={t('world.custom.labelPlaceholder')}
            aria-label={t('world.custom.labelOf', { n: i + 1 })}
            onChange={(e) =>
              update(rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))
            }
          />
          <textarea
            className="field__input field__input--area"
            rows={2}
            value={row.value}
            maxLength={WORLD_LIMITS.customValue}
            aria-label={t('world.custom.valueOf', { n: i + 1 })}
            onChange={(e) =>
              update(rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))
            }
          />
          <button
            type="button"
            className="tool-btn"
            aria-label={t('world.custom.remove', { n: i + 1 })}
            onClick={() => update(rows.filter((_, j) => j !== i))}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn--ghost"
        disabled={rows.length >= WORLD_LIMITS.maxCustom}
        data-testid="custom-add"
        onClick={() => update([...rows, { label: '', value: '' }])}
      >
        <Plus size={16} aria-hidden="true" /> {t('world.custom.add')}
      </button>
    </div>
  )
}

interface TimelineProps {
  scope: string
  items: TimelineEvent[]
  onSave: (items: TimelineEvent[]) => Promise<void>
}

/** Chronologie biographique : « quand » (texte libre : 1432, enfance…) et « quoi ». */
export function TimelineEditor({ scope, items, onSave }: TimelineProps): React.JSX.Element {
  const { t } = useTranslation()
  const [rows, setRows] = useState(items)
  const { schedule } = useAutosaved<TimelineEvent[]>(scope, onSave)

  const update = (next: TimelineEvent[]): void => {
    setRows(next)
    schedule(next)
  }

  return (
    <div className="list-editor" data-testid="timeline">
      {rows.map((row, i) => (
        <div key={i} className="list-editor__row">
          <input
            className="field__input list-editor__label"
            value={row.when}
            maxLength={WORLD_LIMITS.timelineWhen}
            placeholder={t('world.timeline.whenPlaceholder')}
            aria-label={t('world.timeline.whenOf', { n: i + 1 })}
            onChange={(e) =>
              update(rows.map((r, j) => (j === i ? { ...r, when: e.target.value } : r)))
            }
          />
          <textarea
            className="field__input field__input--area"
            rows={2}
            value={row.what}
            maxLength={WORLD_LIMITS.timelineWhat}
            placeholder={t('world.timeline.whatPlaceholder')}
            aria-label={t('world.timeline.whatOf', { n: i + 1 })}
            onChange={(e) =>
              update(rows.map((r, j) => (j === i ? { ...r, what: e.target.value } : r)))
            }
          />
          <button
            type="button"
            className="tool-btn"
            aria-label={t('world.timeline.remove', { n: i + 1 })}
            onClick={() => update(rows.filter((_, j) => j !== i))}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn--ghost"
        disabled={rows.length >= WORLD_LIMITS.maxTimeline}
        data-testid="timeline-add"
        onClick={() => update([...rows, { when: '', what: '' }])}
      >
        <Plus size={16} aria-hidden="true" /> {t('world.timeline.add')}
      </button>
    </div>
  )
}
