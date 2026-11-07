import { useTranslation } from 'react-i18next'
import { ProgressBar } from '@renderer/components/ProgressBar'
import { useGoalProgress } from '@renderer/features/editor/use-goal-progress'
import { formatNumber } from '@renderer/lib/format'
import { useEditorStore } from '@renderer/store/editor-store'
import { useProjectStore } from '@renderer/store/project-store'

/** Barre d'état : projet, enregistrement, objectifs en cours, total de mots du projet. */
export function StatusBar(): React.JSX.Element {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const savedWords = useProjectStore((s) => s.projectWordCount)
  const saveStatus = useProjectStore((s) => s.saveStatus)
  const noticeKey = useProjectStore((s) => s.noticeKey)
  const selectedNode = useProjectStore((s) => s.nodes.find((n) => n.id === s.selectedNodeId))
  const stats = useEditorStore((s) => s.stats)
  const goals = useGoalProgress()
  const goal = project?.meta.wordGoal ?? null

  // Total du projet en direct : on remplace les mots enregistrés de la scène par ceux affichés.
  const live = stats && selectedNode && stats.nodeId === selectedNode.id
  const words = live ? savedWords + stats.words - selectedNode.wordCount : savedWords

  return (
    <footer className="statusbar">
      <span className="statusbar__project" data-testid="status-project">
        {project ? project.meta.title : t('status.noProject')}
      </span>
      <span className="statusbar__center" role="status" aria-live="polite">
        {noticeKey ? (
          t(noticeKey)
        ) : project && saveStatus !== 'idle' ? (
          <span data-testid="save-status" data-status={saveStatus}>
            {t(`status.save.${saveStatus}`)}
          </span>
        ) : null}
      </span>
      <span className="statusbar__goals" data-testid="status-goals">
        {goals
          .filter((g) => g.id !== 'project')
          .map((g) => (
            <span key={g.id} className="statusbar__goal" data-testid={`status-goal-${g.id}`}>
              {t(`goals.short.${g.id}`)}{' '}
              {t('goals.progress', { value: formatNumber(g.value), goal: formatNumber(g.goal) })}
              <ProgressBar ratio={g.ratio} reached={g.reached} label={t(`goals.${g.id}`)} />
            </span>
          ))}
      </span>
      <span data-testid="status-words">
        {goal
          ? t('status.wordsOfGoal', { words: formatNumber(words), goal: formatNumber(goal) })
          : t('status.words', { count: words, formatted: formatNumber(words) })}
      </span>
    </footer>
  )
}
