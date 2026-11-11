// @vitest-environment node
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  backupFileName,
  createBackup,
  healthyBackupsNewestFirst,
  listBackups,
  parseBackupName,
  selectBackupsToDelete,
  type BackupEntry
} from '../../../src/main/data/backups'
import { openDatabase } from '../../../src/main/data/database'
import { migrate } from '../../../src/main/data/migrations'
import { registerTmpCleanup, tmpDir } from './helpers'

registerTmpCleanup()

const at = (iso: string): Date => new Date(iso)

function entry(reason: BackupEntry['reason'], iso: string): BackupEntry {
  const createdAt = at(iso)
  return { fileName: backupFileName(reason, createdAt), reason, createdAt, attempt: 1 }
}

describe('noms de sauvegardes', () => {
  it('fait un aller-retour nom ↔ date/raison', () => {
    const name = backupFileName('manual', at('2026-03-04T05:06:07Z'))
    expect(name).toBe('20260304-050607-manual.db')
    const parsed = parseBackupName(name)
    expect(parsed?.reason).toBe('manual')
    expect(parsed?.createdAt.toISOString()).toBe('2026-03-04T05:06:07.000Z')
  })

  it('ignore les fichiers étrangers', () => {
    expect(parseBackupName('notes.txt')).toBeNull()
    expect(parseBackupName('20260304-050607-auto.db.partial')).toBeNull()
  })
})

describe('rétention', () => {
  const now = at('2026-06-30T12:00:00Z')

  it('garde les 10 automatiques les plus récentes + la dernière de chaque jour (14 j)', () => {
    const entries: BackupEntry[] = []
    // 30 sauvegardes, 3 par jour pendant 10 jours (toutes dans la fenêtre de 14 jours)
    for (let d = 0; d < 10; d++) {
      for (const h of ['08', '12', '20']) {
        const day = String(20 + d).padStart(2, '0')
        entries.push(entry('auto', `2026-06-${day}T${h}:00:00Z`))
      }
    }
    const deleted = new Set(selectBackupsToDelete(entries, now))
    const kept = entries.filter((e) => !deleted.has(e.fileName))
    // 10 plus récentes (≈ 3 jours et demi) + une par jour pour les autres jours
    expect(kept.length).toBeGreaterThanOrEqual(10)
    expect(kept.length).toBeLessThan(entries.length)
    // la plus récente de chaque jour est conservée
    for (let d = 0; d < 10; d++) {
      const day = String(20 + d).padStart(2, '0')
      expect(deleted.has(backupFileName('auto', at(`2026-06-${day}T20:00:00Z`)))).toBe(false)
    }
    // les doublons anciens du même jour sont supprimés
    expect(deleted.has(backupFileName('auto', at('2026-06-20T08:00:00Z')))).toBe(true)
  })

  it('supprime les automatiques de plus de 14 jours hors des 10 plus récentes', () => {
    const entries = [
      entry('auto', '2026-05-01T10:00:00Z'),
      ...Array.from({ length: 10 }, (_, i) =>
        entry('auto', `2026-06-${String(21 + i).padStart(2, '0')}T10:00:00Z`)
      )
    ]
    expect(selectBackupsToDelete(entries, now)).toEqual([
      backupFileName('auto', at('2026-05-01T10:00:00Z'))
    ])
  })

  it('garde 20 manuelles et 5 avant-migration', () => {
    const manual = Array.from({ length: 25 }, (_, i) =>
      entry('manual', `2026-01-${String(i + 1).padStart(2, '0')}T10:00:00Z`)
    )
    const pre = Array.from({ length: 7 }, (_, i) =>
      entry('pre-migration', `2026-02-${String(i + 1).padStart(2, '0')}T10:00:00Z`)
    )
    const deleted = selectBackupsToDelete([...manual, ...pre], now)
    expect(deleted.filter((n) => n.endsWith('-manual.db'))).toHaveLength(5)
    expect(deleted.filter((n) => n.endsWith('-pre-migration.db'))).toHaveLength(2)
    // ce sont bien les plus anciennes
    expect(deleted).toContain(backupFileName('manual', at('2026-01-01T10:00:00Z')))
  })
})

describe('création', () => {
  function makeDb(): { db: ReturnType<typeof openDatabase>; dir: string } {
    const dir = tmpDir()
    const db = openDatabase(join(dir, 'project.db'))
    migrate(db)
    db.prepare(
      `INSERT INTO project (id, title, created_at, updated_at) VALUES (1, 'T', 'x', 'x')`
    ).run()
    return { db, dir }
  }

  it('produit une copie cohérente et lisible, sans fichier temporaire résiduel', () => {
    const { db, dir } = makeDb()
    const backups = join(dir, 'backups')
    const info = createBackup(db, backups, 'manual', at('2026-06-30T12:00:00Z'))
    expect(info.fileName).toBe('20260630-120000-manual.db')
    expect(info.sizeBytes).toBeGreaterThan(0)
    expect(readdirSync(backups).some((f) => f.endsWith('.partial'))).toBe(false)
    expect(healthyBackupsNewestFirst(backups).map((b) => b.fileName)).toEqual([info.fileName])
    db.close()
  })

  it('la copie la plus récente d’une même seconde est la dernière créée (jamais élaguée)', () => {
    const { db, dir } = makeDb()
    const backups = join(dir, 'backups')
    const when = at('2026-06-30T12:00:00Z')
    let last = ''
    // Plus de copies que la rétention (10) dans la même seconde : « …-auto-12.db » doit survivre.
    for (let i = 0; i < 12; i++) last = createBackup(db, backups, 'auto', when).fileName
    expect(last).toBe('20260630-120000-auto-12.db')
    const names = listBackups(backups).map((b) => b.fileName)
    expect(names).toHaveLength(10)
    expect(names[0]).toBe(last)
    expect(healthyBackupsNewestFirst(backups)[0]?.fileName).toBe(last)
    db.close()
  })

  it('ne remplace jamais une sauvegarde existante créée la même seconde', () => {
    const { db, dir } = makeDb()
    const backups = join(dir, 'backups')
    const when = at('2026-06-30T12:00:00Z')
    const a = createBackup(db, backups, 'manual', when)
    const b = createBackup(db, backups, 'manual', when)
    expect(a.fileName).not.toBe(b.fileName)
    expect(listBackups(backups)).toHaveLength(2)
    db.close()
  })

  it('écarte les fichiers corrompus des candidats à la restauration et nettoie les .partial', () => {
    const { db, dir } = makeDb()
    const backups = join(dir, 'backups')
    createBackup(db, backups, 'manual', at('2026-06-30T12:00:00Z'))
    writeFileSync(join(backups, '20260630-130000-auto.db'), 'ceci n’est pas une base SQLite')
    writeFileSync(join(backups, '20260630-140000-auto.db.partial'), 'reste')
    const healthy = healthyBackupsNewestFirst(backups)
    expect(healthy.map((b) => b.reason)).toEqual(['manual'])
    createBackup(db, backups, 'auto', at('2026-06-30T15:00:00Z'))
    expect(existsSync(join(backups, '20260630-140000-auto.db.partial'))).toBe(false)
    db.close()
  })
})
