import { computeGoals, type GoalProgress } from '@renderer/lib/goals'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useEditorStore } from '@renderer/store/editor-store'
import { useProjectStore } from '@renderer/store/project-store'

/** Progression en direct des objectifs définis (partagée avec la barre d'état). */
export function useGoalProgress(): GoalProgress[] {
  const project = useProjectStore((s) => s.project)
  const nodes = useProjectStore((s) => s.nodes)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const projectWords = useProjectStore((s) => s.projectWordCount)
  const sessionStart = useProjectStore((s) => s.sessionStartWords)
  const todayWords = useProjectStore((s) => s.todayWords)
  const dailyGoal = useProjectStore((s) => s.dailyGoal)
  const sessionGoal = useEditorSettings((s) => s.sessionGoal)
  const stats = useEditorStore((s) => s.stats)

  const node = nodes.find((n) => n.id === selectedId)
  const editing = node && stats && stats.nodeId === node.id ? { node, stats } : null
  return computeGoals({
    scene: editing
      ? {
          liveWords: editing.stats.words,
          savedWords: editing.node.wordCount,
          goal: editing.node.wordGoal
        }
      : null,
    projectWords,
    projectGoal: project?.meta.wordGoal ?? null,
    sessionStartWords: sessionStart,
    sessionGoal,
    todayWords,
    dailyGoal
  })
}
