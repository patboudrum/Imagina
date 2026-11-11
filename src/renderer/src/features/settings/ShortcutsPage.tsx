import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, RotateCcw, X } from 'lucide-react'
import { shortcutLabel } from '@renderer/features/commands/shortcut-actions'
import {
  eventToCombo,
  formatCombo,
  MAX_BINDINGS,
  SHORTCUT_IDS,
  type ShortcutId
} from '@renderer/lib/shortcuts'
import { bindingsOf, isCustomized, useShortcuts } from '@renderer/store/shortcuts-store'

interface Pending {
  id: ShortcutId
  combo: string
  conflictWith: ShortcutId
}

/** Personnalisation des raccourcis : ajouter, retirer, rétablir ; conflits signalés, jamais silencieux. */
export function ShortcutsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const overrides = useShortcuts((s) => s.overrides)
  const state = useShortcuts()
  const bindings = bindingsOf(state)
  const [recordingId, setRecordingId] = useState<ShortcutId | null>(null)
  const [message, setMessage] = useState<{ id: ShortcutId; text: string } | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const setRecording = useShortcuts((s) => s.setRecording)

  // Pendant l'enregistrement, rien d'autre ne réagit au clavier (voir useGlobalShortcuts).
  useEffect(() => {
    setRecording(recordingId !== null)
    return () => setRecording(false)
  }, [recordingId, setRecording])

  useEffect(() => {
    if (recordingId === null) return
    const onKey = (e: KeyboardEvent): void => {
      if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        setRecordingId(null)
        return
      }
      const combo = eventToCombo(e)
      if (combo === null) {
        setMessage({ id: recordingId, text: t('settings.shortcuts.unsupported') })
        return
      }
      const result = useShortcuts.getState().add(recordingId, combo)
      if (result.ok) {
        setMessage(null)
        setPending(null)
      } else if (result.reason === 'conflict' && result.conflictWith) {
        setPending({ id: recordingId, combo, conflictWith: result.conflictWith })
        setMessage(null)
      } else {
        setMessage({ id: recordingId, text: t(`settings.shortcuts.problem.${result.reason}`) })
      }
      setRecordingId(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recordingId, t])

  const takeOver = (): void => {
    if (!pending) return
    const store = useShortcuts.getState()
    store.remove(pending.conflictWith, pending.combo)
    store.add(pending.id, pending.combo)
    setPending(null)
  }

  return (
    <section className="settings-card" aria-labelledby="settings-shortcuts">
      <h2 id="settings-shortcuts" className="settings-card__title">
        {t('settings.shortcuts.title')}
      </h2>
      <p className="settings-card__intro">{t('settings.shortcuts.intro')}</p>

      {pending && (
        <div
          className="settings-result settings-result--bad"
          role="alert"
          data-testid="shortcut-conflict"
        >
          <p>
            {t('settings.shortcuts.conflict', {
              combo: formatCombo(pending.combo),
              action: shortcutLabel(pending.conflictWith, t)
            })}
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn"
              onClick={takeOver}
              data-testid="shortcut-takeover"
            >
              {t('settings.shortcuts.takeOver')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setPending(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      <ul className="shortcut-list" data-testid="shortcut-list">
        {SHORTCUT_IDS.map((id) => {
          const label = shortcutLabel(id, t)
          const list = bindings[id]
          const recording = recordingId === id
          return (
            <li key={id} className="shortcut-row" data-testid={`shortcut-${id}`}>
              <span className="shortcut-row__label">{label}</span>
              <span className="shortcut-row__keys">
                {list.length === 0 && !recording && (
                  <span className="shortcut-row__none">{t('settings.shortcuts.none')}</span>
                )}
                {list.map((combo) => (
                  <span key={combo} className="shortcut-chip">
                    <kbd>{formatCombo(combo)}</kbd>
                    <button
                      type="button"
                      className="shortcut-chip__remove"
                      aria-label={t('settings.shortcuts.remove', {
                        combo: formatCombo(combo),
                        action: label
                      })}
                      title={t('settings.shortcuts.remove', {
                        combo: formatCombo(combo),
                        action: label
                      })}
                      onClick={() => useShortcuts.getState().remove(id, combo)}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
                {recording ? (
                  <span className="shortcut-row__recording" role="status">
                    {t('settings.shortcuts.press')}
                  </span>
                ) : (
                  list.length < MAX_BINDINGS && (
                    <button
                      type="button"
                      className="btn btn--ghost shortcut-row__add"
                      aria-label={t('settings.shortcuts.add', { action: label })}
                      title={t('settings.shortcuts.add', { action: label })}
                      onClick={() => {
                        setMessage(null)
                        setPending(null)
                        setRecordingId(id)
                      }}
                      data-testid={`shortcut-add-${id}`}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  )
                )}
                {isCustomized(overrides, id) && (
                  <button
                    type="button"
                    className="btn btn--ghost shortcut-row__add"
                    aria-label={t('settings.shortcuts.resetOne', { action: label })}
                    title={t('settings.shortcuts.resetOne', { action: label })}
                    onClick={() => useShortcuts.getState().reset(id)}
                    data-testid={`shortcut-reset-${id}`}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                  </button>
                )}
              </span>
              {message?.id === id && (
                <span className="shortcut-row__error" role="alert">
                  {message.text}
                </span>
              )}
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        className="btn settings-reset"
        onClick={() => useShortcuts.getState().resetAll()}
        data-testid="shortcuts-reset-all"
      >
        {t('settings.shortcuts.resetAll')}
      </button>
    </section>
  )
}
