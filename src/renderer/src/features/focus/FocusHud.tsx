import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useGoalProgress } from '@renderer/features/editor/use-goal-progress'
import { formatNumber } from '@renderer/lib/format'
import { useEditorStore } from '@renderer/store/editor-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useProjectStore } from '@renderer/store/project-store'
import { TypingSounds } from './typing-sound'

/**
 * Indications discrètes en bas de l'écran : mots de la scène, progression de la séance (trait
 * fin), et — seule chose jamais masquée — l'avertissement si l'enregistrement échoue.
 */
export function FocusHud(): React.JSX.Element {
  const { t } = useTranslation()
  const showCounter = useFocusSettings((s) => s.showCounter)
  const sounds = useFocusSettings((s) => s.sounds)
  const words = useEditorStore((s) => s.stats?.words ?? null)
  const saveStatus = useProjectStore((s) => s.saveStatus)
  const session = useGoalProgress().find((g) => g.id === 'session')

  // Carillon (optionnel) quand l'objectif de séance vient d'être atteint — pas s'il l'était déjà à l'entrée.
  const wasReached = useRef(session?.reached ?? false)
  const player = useRef<TypingSounds | null>(null)
  const reached = session?.reached ?? false
  useEffect(() => {
    if (reached && !wasReached.current && sounds) {
      player.current ??= new TypingSounds()
      player.current.play('chime')
    }
    wasReached.current = reached
  }, [reached, sounds])

  return (
    <>
      {saveStatus === 'error' && (
        <div className="focus-hud__alert" role="alert" data-testid="focus-save-error">
          {t('status.save.error')}
        </div>
      )}
      {showCounter && (
        <div className="focus-hud" role="status" aria-live="off" data-testid="focus-hud">
          <span data-testid="focus-words">
            {t('editor.stats.words', {
              count: words ?? 0,
              formatted: formatNumber(words ?? 0)
            })}
          </span>
          {session && (
            <span data-testid="focus-session" data-reached={session.reached}>
              {t('focus.hud.session', {
                value: formatNumber(session.value),
                goal: formatNumber(session.goal)
              })}
            </span>
          )}
        </div>
      )}
      {session && (
        <div
          className="focus-progress"
          data-reached={session.reached}
          style={{ width: `${Math.round(session.ratio * 100)}%` }}
          aria-hidden="true"
        />
      )}
    </>
  )
}
