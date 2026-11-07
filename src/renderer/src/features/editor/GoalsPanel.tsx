import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ProgressBar } from '@renderer/components/ProgressBar'
import { parseGoalInput, type GoalId, type GoalProgress } from '@renderer/lib/goals'
import { subtreeWords } from '@renderer/lib/outline'
import { useGoalProgress } from './use-goal-progress'
import { formatNumber } from '@renderer/lib/format'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useProjectStore } from '@renderer/store/project-store'

interface FieldProps {
  id: GoalId
  label: string
  /** Valeur enregistrée de l'objectif (null = aucun). */
  goal: number | null
  progress: GoalProgress | undefined
  onCommit: (goal: number | null) => void
}

function GoalField({ id, label, goal, progress, onCommit }: FieldProps): React.JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (goal === null ? '' : formatNumber(goal))
  const invalid = draft !== null && parseGoalInput(draft) === undefined

  const commit = (): void => {
    if (draft === null) return
    const parsed = parseGoalInput(draft)
    setDraft(null)
    if (parsed !== undefined && parsed !== goal) onCommit(parsed)
  }

  return (
    <div className="goal" data-testid={`goal-${id}`}>
      <label className="goal__label" htmlFor={`goal-input-${id}`}>
        {label}
      </label>
      <input
        id={`goal-input-${id}`}
        className="goal__input"
        inputMode="numeric"
        value={shown}
        placeholder={t('goals.none')}
        aria-invalid={invalid}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setDraft(null)
        }}
      />
      {progress && (
        <>
          <ProgressBar ratio={progress.ratio} reached={progress.reached} label={label} />
          <span className="goal__value">
            {t('goals.progress', {
              value: formatNumber(progress.value),
              goal: formatNumber(progress.goal)
            })}
          </span>
        </>
      )}
    </div>
  )
}

/** Objectifs d'écriture : scène, séance, jour, projet (section de l'inspecteur). */
export function GoalsPanel(): React.JSX.Element {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const node = useProjectStore((s) => s.nodes.find((n) => n.id === s.selectedNodeId))
  const nodes = useProjectStore((s) => s.nodes)
  const dailyGoal = useProjectStore((s) => s.dailyGoal)
  const setNodeWordGoal = useProjectStore((s) => s.setNodeWordGoal)
  const setProjectWordGoal = useProjectStore((s) => s.setProjectWordGoal)
  const setDailyGoal = useProjectStore((s) => s.setDailyGoal)
  const sessionGoal = useEditorSettings((s) => s.sessionGoal)
  const updateSettings = useEditorSettings((s) => s.update)
  const progress = useGoalProgress()
  const byId = (id: GoalId): GoalProgress | undefined => progress.find((p) => p.id === id)

  // Chapitre ou partie : la progression est la somme des mots de tout ce qu'il contient.
  const containerProgress = (): GoalProgress | undefined => {
    if (!node || node.kind === 'scene' || !node.wordGoal) return undefined
    const value = subtreeWords(nodes).get(node.id) ?? 0
    return {
      id: 'scene',
      value,
      goal: node.wordGoal,
      ratio: Math.min(1, value / node.wordGoal),
      reached: value >= node.wordGoal
    }
  }

  return (
    <section aria-label={t('goals.title')} data-testid="goals-panel">
      {node && selectedId !== null && (
        <GoalField
          id="scene"
          label={t(`goals.${node.kind}`)}
          goal={node.wordGoal}
          progress={node.kind === 'scene' ? byId('scene') : containerProgress()}
          onCommit={(goal) => void setNodeWordGoal(node.id, goal)}
        />
      )}
      <GoalField
        id="session"
        label={t('goals.session')}
        goal={sessionGoal}
        progress={byId('session')}
        onCommit={(goal) => updateSettings({ sessionGoal: goal })}
      />
      <GoalField
        id="day"
        label={t('goals.day')}
        goal={dailyGoal}
        progress={byId('day')}
        onCommit={(goal) => void setDailyGoal(goal)}
      />
      <GoalField
        id="project"
        label={t('goals.project')}
        goal={project?.meta.wordGoal ?? null}
        progress={byId('project')}
        onCommit={(goal) => void setProjectWordGoal(goal)}
      />
    </section>
  )
}
