/**
 * Progression des objectifs de mots (scène, séance, jour, projet), calculée en direct :
 * les valeurs enregistrées sont corrigées de l'écart entre le texte affiché et le texte déjà
 * enregistré de la scène en cours d'édition.
 */
export type GoalId = 'scene' | 'session' | 'day' | 'project'

export interface GoalProgress {
  id: GoalId
  value: number
  goal: number
  /** Part accomplie, bornée entre 0 et 1. */
  ratio: number
  reached: boolean
}

export interface GoalInputs {
  /** Scène en cours : mots affichés, mots enregistrés et objectif ; null hors édition. */
  scene: { liveWords: number; savedWords: number; goal: number | null } | null
  projectWords: number
  projectGoal: number | null
  sessionStartWords: number
  sessionGoal: number | null
  todayWords: number
  dailyGoal: number | null
}

function progress(id: GoalId, value: number, goal: number | null): GoalProgress | null {
  if (goal === null || goal <= 0) return null
  const safe = Math.max(0, value)
  return { id, value: safe, goal, ratio: Math.min(1, safe / goal), reached: safe >= goal }
}

/** Objectifs définis, dans un ordre stable : scène, séance, jour, projet. */
export function computeGoals(input: GoalInputs): GoalProgress[] {
  const delta = input.scene ? input.scene.liveWords - input.scene.savedWords : 0
  const liveProject = input.projectWords + delta
  const items = [
    input.scene ? progress('scene', input.scene.liveWords, input.scene.goal) : null,
    progress('session', liveProject - input.sessionStartWords, input.sessionGoal),
    progress('day', input.todayWords + delta, input.dailyGoal),
    progress('project', liveProject, input.projectGoal)
  ]
  return items.filter((item): item is GoalProgress => item !== null)
}

/** Lit un champ d'objectif : vide ou 0 = aucun objectif ; invalide = undefined. */
export function parseGoalInput(raw: string): number | null | undefined {
  const text = raw.replace(/\s/gu, '')
  if (text === '') return null
  if (!/^\d+$/u.test(text)) return undefined
  const value = Number(text)
  if (value === 0) return null
  return value <= 1_000_000 ? value : undefined
}
