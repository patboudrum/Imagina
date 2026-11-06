// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { openDatabase } from '../../../src/main/data/database'
import {
  getSchemaVersion,
  LATEST_VERSION,
  migrate,
  MIGRATIONS,
  needsMigration
} from '../../../src/main/data/migrations'
import { registerTmpCleanup, tmpDir } from './helpers'

registerTmpCleanup()

function freshDb(): ReturnType<typeof openDatabase> {
  return openDatabase(join(tmpDir(), 'p.db'))
}

describe('migrations', () => {
  it('crée le schéma complet sur une base vide', () => {
    const db = freshDb()
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((r) => r.name)
    for (const t of ['project', 'status', 'node', 'writing_log', 'setting', 'node_fts']) {
      expect(tables).toContain(t)
    }
    const statuses = db.prepare('SELECT name FROM status ORDER BY position').all() as {
      name: string
    }[]
    expect(statuses.map((s) => s.name)).toEqual([
      'Idée',
      'Plan',
      'Premier jet',
      'En révision',
      'Révisé',
      'Terminé'
    ])
    db.close()
  })

  it('est idempotente', () => {
    const db = freshDb()
    migrate(db)
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    expect(needsMigration(db)).toBe(false)
    db.close()
  })

  it('active WAL, synchronous=FULL et les clés étrangères', () => {
    const db = freshDb()
    expect((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode).toBe(
      'wal'
    )
    expect((db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous).toBe(2)
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(
      1
    )
    db.close()
  })

  it('refuse une base créée par une version plus récente', () => {
    const db = freshDb()
    db.exec(`PRAGMA user_version = ${LATEST_VERSION + 1}`)
    expect(() => migrate(db)).toThrowError(AppError)
    try {
      migrate(db)
    } catch (error) {
      expect((error as AppError).code).toBe('project-too-new')
    }
    db.close()
  })

  it('annule entièrement une migration qui échoue (tout ou rien)', () => {
    const db = freshDb()
    migrate(db)
    const broken = [
      ...MIGRATIONS,
      {
        version: LATEST_VERSION + 1,
        name: 'cassée',
        sql: 'CREATE TABLE ok_table (id INTEGER); CREATE TABLE ok_table (id INTEGER);'
      }
    ]
    expect(() => migrate(db, broken)).toThrow()
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    const row = db.prepare("SELECT name FROM sqlite_master WHERE name = 'ok_table'").get()
    expect(row).toBeUndefined()
    db.close()
  })

  it("l'index plein texte ignore la casse et les accents et suit les mises à jour", () => {
    const db = freshDb()
    migrate(db)
    db.prepare(
      `INSERT INTO node (kind, position, title, content_text, created_at, updated_at)
       VALUES ('scene', 0, 'Arrivée', 'Un éléphant gris traversait la plaine.', 'x', 'x')`
    ).run()
    const search = (q: string): number =>
      db.prepare('SELECT rowid FROM node_fts WHERE node_fts MATCH ?').all(q).length
    expect(search('ELEPHANT')).toBe(1)
    expect(search('arrivee')).toBe(1)
    db.prepare("UPDATE node SET content_text = 'Un lion roux.' WHERE id = 1").run()
    expect(search('elephant')).toBe(0)
    expect(search('lion')).toBe(1)
    db.prepare('DELETE FROM node WHERE id = 1').run()
    expect(search('lion')).toBe(0)
    db.close()
  })
})
