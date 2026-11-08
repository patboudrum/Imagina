// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { MAX_DICTIONARY_WORD_LENGTH } from '@shared/grammar'
import { openDatabase } from '../../../src/main/data/database'
import {
  getSchemaVersion,
  LATEST_VERSION,
  MIGRATIONS,
  migrate
} from '../../../src/main/data/migrations'
import { ProjectSession } from '../../../src/main/data/project-session'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

function create(): { session: ProjectSession; dir: string } {
  const parent = tmpDir()
  const session = ProjectSession.create(parent, SAMPLE_PROJECT, {
    now: () => new Date('2026-04-01T10:00:00Z')
  })
  return { session, dir: session.dir }
}

describe('migration v4 : correction française', () => {
  it('ajoute le dictionnaire et les règles ignorées à une base v3 sans toucher aux données', () => {
    const db = openDatabase(join(tmpDir(), 'old.db'))
    migrate(db, MIGRATIONS.slice(0, 3))
    expect(getSchemaVersion(db)).toBe(3)
    db.exec(
      `INSERT INTO node (kind, position, title, created_at, updated_at) VALUES ('scene', 0, 'Ancienne', 'x', 'x')`
    )
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    expect((db.prepare('SELECT title FROM node').get() as { title: string }).title).toBe('Ancienne')
    expect(db.prepare('SELECT COUNT(*) AS n FROM dictionary_word').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM ignored_rule').get()).toEqual({ n: 0 })
    db.close()
  })
})

describe('dictionnaire personnel', () => {
  it('ajoute, trie et retire des mots', () => {
    const { session } = create()
    expect(session.listDictionaryWords()).toEqual([])
    session.addDictionaryWord('Zarvolk')
    const words = session.addDictionaryWord('aldéran')
    expect(words.map((w) => w.word)).toEqual(['aldéran', 'Zarvolk'])
    expect(words[0]).toMatchObject({ source: 'user', createdAt: '2026-04-01T10:00:00.000Z' })
    const left = session.removeDictionaryWord(words[0]!.id)
    expect(left.map((w) => w.word)).toEqual(['Zarvolk'])
    session.close()
  })

  it('ne duplique pas un mot déjà présent (la casse compte)', () => {
    const { session } = create()
    session.addDictionaryWord('Zarvolk')
    session.addDictionaryWord('Zarvolk')
    session.addDictionaryWord('zarvolk')
    expect(session.listDictionaryWords().map((w) => w.word)).toEqual(['Zarvolk', 'zarvolk'])
    session.close()
  })

  it('nettoie la saisie et refuse ce qui n’est pas un mot', () => {
    const { session } = create()
    const words = session.addDictionaryWord('  Anne   de\tBretagne  ')
    expect(words.map((w) => w.word)).toEqual(['Anne de Bretagne'])
    for (const bad of ['', '   ', '123', '!!!', 'x'.repeat(MAX_DICTIONARY_WORD_LENGTH + 1)]) {
      expect(() => session.addDictionaryWord(bad)).toThrow(AppError)
    }
    session.close()
  })

  it('supprimer un mot inexistant est sans effet', () => {
    const { session } = create()
    session.addDictionaryWord('Zarvolk')
    expect(session.removeDictionaryWord(9999)).toHaveLength(1)
    session.close()
  })

  it('survit à la fermeture et à la réouverture du projet', () => {
    const { session, dir } = create()
    session.addDictionaryWord('Zarvolk')
    session.ignoreGrammarRule('typo_apostrophe')
    session.setGrammarEnabled(false)
    session.close()
    const reopened = ProjectSession.open(dir)
    expect(reopened.listDictionaryWords().map((w) => w.word)).toEqual(['Zarvolk'])
    expect(reopened.listIgnoredRules().map((r) => r.ruleId)).toEqual(['typo_apostrophe'])
    expect(reopened.isGrammarEnabled()).toBe(false)
    reopened.close()
  })
})

describe('règles ignorées', () => {
  it('ignore puis réactive une règle', () => {
    const { session } = create()
    expect(session.ignoreGrammarRule('r1').map((r) => r.ruleId)).toEqual(['r1'])
    // Ignorer deux fois ne duplique pas.
    expect(session.ignoreGrammarRule('r1')).toHaveLength(1)
    session.ignoreGrammarRule('r2')
    expect(session.reactivateGrammarRule('r1').map((r) => r.ruleId)).toEqual(['r2'])
    session.close()
  })

  it('refuse un identifiant vide ou démesuré', () => {
    const { session } = create()
    expect(() => session.ignoreGrammarRule('')).toThrow(AppError)
    expect(() => session.ignoreGrammarRule('x'.repeat(201))).toThrow(AppError)
    session.close()
  })
})

describe('catégories de contrôle', () => {
  it('ne conserve que les écarts valides par rapport aux valeurs par défaut', () => {
    const { session, dir } = create()
    expect(session.getGrammarOptions()).toEqual({})
    const saved = session.setGrammarOptions({ redon1: true, conj: true, bs: false, nimporte: true })
    expect(saved).toEqual({ redon1: true, bs: false })
    session.close()
    const reopened = ProjectSession.open(dir)
    expect(reopened.getGrammarOptions()).toEqual({ redon1: true, bs: false })
    reopened.close()
  })
})

describe('réglage « correction active »', () => {
  it('est actif par défaut et se coupe par projet', () => {
    const { session } = create()
    expect(session.isGrammarEnabled()).toBe(true)
    expect(session.setGrammarEnabled(false)).toBe(false)
    expect(session.isGrammarEnabled()).toBe(false)
    session.setGrammarEnabled(true)
    expect(session.isGrammarEnabled()).toBe(true)
    session.close()
  })

  it('les changements de dictionnaire déclenchent la sauvegarde automatique', () => {
    const { session } = create()
    expect(session.autoBackupTick()).toBeNull()
    session.addDictionaryWord('Zarvolk')
    expect(session.autoBackupTick()).not.toBeNull()
    session.close()
  })
})
