// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../../src/main/data/database'
import {
  getSchemaVersion,
  LATEST_VERSION,
  migrate,
  MIGRATIONS
} from '../../../src/main/data/migrations'
import { ProjectSession } from '../../../src/main/data/project-session'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

function setup(): { session: ProjectSession; sceneId: number } {
  const clock = new Date('2026-03-10T14:00:00')
  const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT, { now: () => new Date(clock) })
  const scene = session.createNode({ kind: 'scene', parentId: null, title: 'S1' })
  return { session, sceneId: scene.id }
}

describe('migration v2 : objectif de mots par nœud', () => {
  it('ajoute word_goal à une base v1 existante sans toucher aux données', () => {
    const db = openDatabase(join(tmpDir(), 'p.db'))
    migrate(db, MIGRATIONS.slice(0, 1))
    expect(getSchemaVersion(db)).toBe(1)
    db.exec(
      `INSERT INTO node (kind, position, title, created_at, updated_at) VALUES ('scene', 0, 'Ancienne', 'x', 'x')`
    )
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    const row = db.prepare('SELECT title, word_goal FROM node').get() as {
      title: string
      word_goal: number | null
    }
    expect(row).toEqual({ title: 'Ancienne', word_goal: null })
    db.close()
  })
})

describe('objectifs de mots', () => {
  it('enregistre et retire l’objectif d’une scène', () => {
    const { session, sceneId } = setup()
    expect(session.getNode(sceneId).wordGoal).toBeNull()
    expect(session.setNodeWordGoal(sceneId, 1200).wordGoal).toBe(1200)
    expect(session.listNodes()[0]?.wordGoal).toBe(1200)
    expect(session.setNodeWordGoal(sceneId, null).wordGoal).toBeNull()
    session.close()
  })

  it('enregistre l’objectif du projet', () => {
    const { session } = setup()
    expect(session.setProjectWordGoal(50000)).toBe(50000)
    expect(session.getMeta().wordGoal).toBe(50000)
    session.setProjectWordGoal(null)
    expect(session.getMeta().wordGoal).toBeNull()
    session.close()
  })

  it('enregistre l’objectif journalier, transmis à l’ouverture du projet', () => {
    const { session } = setup()
    expect(session.getOpenedProject().dailyGoal).toBeNull()
    session.setDailyGoal(500)
    expect(session.getOpenedProject().dailyGoal).toBe(500)
    session.setDailyGoal(null)
    expect(session.getOpenedProject().dailyGoal).toBeNull()
    session.close()
  })

  it('l’objectif survit à la fermeture et à la réouverture', () => {
    const { session, sceneId } = setup()
    const dir = session.dir
    session.setNodeWordGoal(sceneId, 900)
    session.setDailyGoal(750)
    session.close()
    const reopened = ProjectSession.open(dir)
    expect(reopened.getNode(sceneId).wordGoal).toBe(900)
    expect(reopened.getDailyGoal()).toBe(750)
    reopened.close()
  })

  it('compte les mots nets écrits aujourd’hui à chaque enregistrement', () => {
    const { session, sceneId } = setup()
    expect(session.getTodayWords()).toBe(0)
    expect(session.saveContent(sceneId, docOf('un deux trois quatre cinq')).todayWords).toBe(5)
    expect(session.saveContent(sceneId, docOf('un deux trois')).todayWords).toBe(3)
    expect(session.getOpenedProject().todayWords).toBe(session.getTodayWords())
    session.close()
  })

  it('les mots du jour ne sont jamais négatifs', () => {
    const { session, sceneId } = setup()
    session.saveContent(sceneId, docOf('un deux trois'))
    session.saveContent(sceneId, docOf(''))
    expect(session.getTodayWords()).toBe(0)
    session.close()
  })
})
