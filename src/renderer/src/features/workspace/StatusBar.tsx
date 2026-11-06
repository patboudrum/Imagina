import { useTranslation } from 'react-i18next'
import { formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'

/** Barre d'état : projet, état de l'enregistrement, total de mots (et objectif). */
export function StatusBar(): React.JSX.Element {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const words = useProjectStore((s) => s.projectWordCount)
  const saveStatus = useProjectStore((s) => s.saveStatus)
  const noticeKey = useProjectStore((s) => s.noticeKey)
  const goal = project?.meta.wordGoal ?? null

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
      <span data-testid="status-words">
        {goal
          ? t('status.wordsOfGoal', { words: formatNumber(words), goal: formatNumber(goal) })
          : t('status.words', { count: words, formatted: formatNumber(words) })}
      </span>
    </footer>
  )
}
