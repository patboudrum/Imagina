// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isIntegrityOk, openDatabase } from '../../../src/main/data/database'
import { registerTmpCleanup, tmpDir } from './helpers'

registerTmpCleanup()

describe('arrêt brutal du processus (SIGKILL)', () => {
  it('conserve les transactions validées et ignore celle en cours', () => {
    const dir = tmpDir()
    const dbPath = join(dir, 'crash.db')
    const script = join(dir, 'child.mjs')
    // Même réglages que l'application : WAL + synchronous=FULL.
    writeFileSync(
      script,
      `
      import { DatabaseSync } from 'node:sqlite'
      const db = new DatabaseSync(process.argv[2])
      db.exec('PRAGMA journal_mode = WAL')
      db.exec('PRAGMA synchronous = FULL')
      db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)')
      for (let i = 1; i <= 50; i++) db.prepare('INSERT INTO t (v) VALUES (?)').run('validé ' + i)
      db.exec('BEGIN')
      db.exec("INSERT INTO t (v) VALUES ('non validé')")
      process.kill(process.pid, 'SIGKILL')
      `
    )
    const child = spawnSync(process.execPath, [script, dbPath], { encoding: 'utf8' })
    if (process.platform === 'win32') {
      // Windows n'a pas de signaux : process.kill(…, 'SIGKILL') termine brutalement le processus
      // avec un code de sortie non nul et sans signal rapporté.
      expect(child.stderr).toBe('')
      expect(child.status).not.toBe(0)
    } else {
      expect(child.signal).toBe('SIGKILL')
    }

    const db = openDatabase(dbPath)
    try {
      expect(isIntegrityOk(db)).toBe(true)
      const rows = db.prepare('SELECT v FROM t ORDER BY id').all() as { v: string }[]
      expect(rows).toHaveLength(50)
      expect(rows.some((r) => r.v === 'non validé')).toBe(false)
    } finally {
      db.close()
    }
  })
})
