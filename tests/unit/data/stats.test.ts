// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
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

function setup(start = '2026-03-10T14:00:00'): {
  session: ProjectSession
  sceneId: number
  at: (iso: string) => void
} {
  let current = new Date(start)
  const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT, { now: () => new Date(current) })
  const scene = session.createNode({ kind: 'scene', parentId: null, title: 'S1' })
  return { session, sceneId: scene.id, at: (iso) => void (current = new Date(iso)) }
}

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `mot${i}`).join(' ')
}

describe('migration v8 : séances d’écriture', () => {
  it('ajoute la table sans toucher au journal existant', () => {
    const db = openDatabase(join(tmpDir(), 'p.db'))
    migrate(db, MIGRATIONS.slice(0, 7))
    db.exec(
      `INSERT INTO writing_log (day, words_added, updated_at) VALUES ('2026-01-01', 120, 'x')`
    )
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    expect(db.prepare('SELECT words_added FROM writing_log').get()).toEqual({ words_added: 120 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM writing_session').get()).toEqual({ n: 0 })
    db.close()
  })
})

describe('séances d’écriture', () => {
  it('ouvre une séance au premier enregistrement puis la prolonge', () => {
    const { session, sceneId, at } = setup()
    session.saveContent(sceneId, docOf(words(50)))
    at('2026-03-10T14:00:20')
    session.saveContent(sceneId, docOf(words(120)))
    at('2026-03-10T14:00:50')
    session.saveContent(sceneId, docOf(words(100))) // coupes

    const { sessions } = session.getStatsOverview()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({
      day: '2026-03-10',
      activeSeconds: 30 + 20 + 30,
      wordsAdded: 120,
      wordsRemoved: 20
    })
    session.close()
  })

  it('ouvre une nouvelle séance après une longue pause', () => {
    const { session, sceneId, at } = setup()
    session.saveContent(sceneId, docOf(words(10)))
    at('2026-03-10T15:00:00')
    session.saveContent(sceneId, docOf(words(30)))
    const { sessions } = session.getStatsOverview()
    expect(sessions.map((s) => s.wordsAdded)).toEqual([10, 20])
    session.close()
  })

  it('une séance ne chevauche pas minuit : chacune garde son jour', () => {
    const { session, sceneId, at } = setup('2026-03-10T23:58:00')
    session.saveContent(sceneId, docOf(words(10)))
    at('2026-03-11T00:01:00')
    session.saveContent(sceneId, docOf(words(25)))
    const { sessions, days } = session.getStatsOverview()
    expect(sessions.map((s) => s.day)).toEqual(['2026-03-10', '2026-03-11'])
    expect(days.map((d) => d.day)).toEqual(['2026-03-10', '2026-03-11'])
    session.close()
  })

  it('un texte inchangé ne crée pas de séance', () => {
    const { session, sceneId } = setup()
    session.saveContent(sceneId, docOf(words(10)))
    session.saveContent(sceneId, docOf(words(10)))
    expect(session.getStatsOverview().sessions).toHaveLength(1)
    session.close()
  })

  it('les opérations qui déplacent du texte (fusion) n’en créent pas', () => {
    const { session, sceneId, at } = setup()
    const other = session.createNode({ kind: 'scene', parentId: null, title: 'S2' })
    session.saveContent(sceneId, docOf(words(10)))
    session.saveContent(other.id, docOf(words(10)))
    at('2026-03-10T16:00:00')
    const before = session.getStatsOverview()
    session.mergeWithNext(sceneId)
    const after = session.getStatsOverview()
    expect(after.sessions).toEqual(before.sessions)
    expect(after.days).toEqual(before.days)
    session.close()
  })
})

describe('aperçu des statistiques', () => {
  it('renvoie le journal, les objectifs et le jour courant', () => {
    const { session, sceneId } = setup()
    session.saveContent(sceneId, docOf(words(40)))
    session.setDailyGoal(500)
    const overview = session.getStatsOverview()
    expect(overview).toMatchObject({
      today: '2026-03-10',
      wordGoal: 80000,
      dailyGoal: 500,
      projectWords: 40,
      deadline: null
    })
    expect(overview.days).toEqual([
      {
        day: '2026-03-10',
        wordsAdded: 40,
        wordsRemoved: 0,
        charsAdded: expect.any(Number),
        charsRemoved: 0
      }
    ])
    session.close()
  })

  it('enregistre et retire la date limite, et survit à la réouverture', () => {
    const parent = tmpDir()
    const session = ProjectSession.create(parent, SAMPLE_PROJECT)
    expect(session.setDeadline('2026-12-31')).toBe('2026-12-31')
    const dir = session.dir
    session.close()
    const reopened = ProjectSession.open(dir)
    expect(reopened.getDeadline()).toBe('2026-12-31')
    expect(reopened.setDeadline(null)).toBeNull()
    expect(reopened.getDeadline()).toBeNull()
    reopened.close()
  })

  it('ignore une date limite illisible dans les réglages', () => {
    const { session } = setup()
    session.setDeadline('2026-12-31')
    // @ts-expect-error accès au détail privé pour simuler une base abîmée
    session.db
      .prepare("UPDATE setting SET value = 'pas une date' WHERE key = 'goal.deadline'")
      .run()
    expect(session.getDeadline()).toBeNull()
    session.close()
  })
})

describe('analyse du texte d’un projet', () => {
  it('couvre le manuscrit hors corbeille, ou un chapitre et ses scènes', () => {
    const { session, sceneId } = setup()
    const chapter = session.createNode({ kind: 'chapter', parentId: null, title: 'C1' })
    const inChapter = session.createNode({ kind: 'scene', parentId: chapter.id, title: 'S2' })
    const trashed = session.createNode({ kind: 'scene', parentId: null, title: 'S3' })
    session.saveContent(sceneId, docOf('Un deux trois.'))
    session.saveContent(inChapter.id, docOf('Quatre cinq.'))
    session.saveContent(trashed.id, docOf('Six sept huit neuf.'))
    session.trashNode(trashed.id)

    expect(session.getTextStats({ kind: 'project' }).words).toBe(5)
    expect(session.getTextStats({ kind: 'node', id: chapter.id }).words).toBe(2)
    expect(session.getTextStats({ kind: 'node', id: sceneId })).toMatchObject({
      words: 3,
      sentences: 1
    })
    session.close()
  })

  it('refuse un élément inconnu ou à la corbeille', () => {
    const { session, sceneId } = setup()
    const code = (fn: () => unknown): string | undefined => {
      try {
        fn()
      } catch (e) {
        return e instanceof AppError ? e.code : 'autre'
      }
      return undefined
    }
    expect(code(() => session.getTextStats({ kind: 'node', id: 9999 }))).toBe('node-not-found')
    session.trashNode(sceneId)
    expect(code(() => session.getTextStats({ kind: 'node', id: sceneId }))).toBe('node-not-found')
    session.close()
  })
})
