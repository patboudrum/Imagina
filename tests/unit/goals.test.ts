import { describe, expect, it } from 'vitest'
import { computeGoals, parseGoalInput, type GoalInputs } from '@renderer/lib/goals'

const base: GoalInputs = {
  scene: null,
  projectWords: 1000,
  projectGoal: null,
  sessionStartWords: 900,
  sessionGoal: null,
  todayWords: 150,
  dailyGoal: null
}

describe('objectifs de mots', () => {
  it('n’affiche que les objectifs définis', () => {
    expect(computeGoals(base)).toEqual([])
    const goals = computeGoals({ ...base, dailyGoal: 300, projectGoal: 80000 })
    expect(goals.map((g) => g.id)).toEqual(['day', 'project'])
  })

  it('corrige les valeurs enregistrées de l’écart de la scène en cours', () => {
    const goals = computeGoals({
      ...base,
      scene: { liveWords: 140, savedWords: 100, goal: 200 },
      sessionGoal: 500,
      dailyGoal: 300,
      projectGoal: 2000
    })
    const by = Object.fromEntries(goals.map((g) => [g.id, g]))
    expect(by['scene']).toMatchObject({ value: 140, goal: 200, reached: false })
    expect(by['session']?.value).toBe(1040 - 900)
    expect(by['day']?.value).toBe(190)
    expect(by['project']?.value).toBe(1040)
  })

  it('borne la progression à 100 % et signale l’objectif atteint', () => {
    const [goal] = computeGoals({ ...base, dailyGoal: 100 })
    expect(goal).toMatchObject({ ratio: 1, reached: true, value: 150 })
  })

  it('une séance négative (texte supprimé) reste à zéro', () => {
    const [goal] = computeGoals({ ...base, projectWords: 800, sessionGoal: 100 })
    expect(goal?.value).toBe(0)
  })

  it('lit les champs de saisie', () => {
    expect(parseGoalInput('')).toBeNull()
    expect(parseGoalInput('0')).toBeNull()
    expect(parseGoalInput('1500')).toBe(1500)
    expect(parseGoalInput('1 500')).toBe(1500)
    expect(parseGoalInput(' 80 000 ')).toBe(80000)
    expect(parseGoalInput('abc')).toBeUndefined()
    expect(parseGoalInput('-5')).toBeUndefined()
    expect(parseGoalInput('12,5')).toBeUndefined()
    expect(parseGoalInput('99999999')).toBeUndefined()
  })
})
