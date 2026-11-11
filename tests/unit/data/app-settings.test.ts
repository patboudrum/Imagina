// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BACKUP_INTERVALS,
  DEFAULT_BACKUP_SETTINGS,
  parseBackupPatch,
  sanitizeAppSettings,
  sanitizeBackupSettings
} from '@shared/app-settings'
import { AppError } from '@shared/errors'
import { readAppSettings, updateBackupSettings } from '../../../src/main/data/app-settings'
import {
  backupFileName,
  createBackup,
  DEFAULT_RETENTION,
  listBackups,
  selectBackupsToDelete,
  type BackupEntry
} from '../../../src/main/data/backups'
import { checkIntegrity, openDatabase } from '../../../src/main/data/database'
import { migrate } from '../../../src/main/data/migrations'
import { ProjectManager } from '../../../src/main/project-manager'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

const entry = (iso: string): BackupEntry => {
  const createdAt = new Date(iso)
  return { fileName: backupFileName('auto', createdAt), reason: 'auto', createdAt, attempt: 1 }
}

describe('réglages de l’application : validation', () => {
  it('retombe sur les défauts pour toute valeur invalide', () => {
    expect(sanitizeAppSettings(null).backup).toEqual(DEFAULT_BACKUP_SETTINGS)
    expect(
      sanitizeBackupSettings({ autoIntervalMinutes: 7, keepRecent: 1000, keepDailyDays: -1 })
    ).toEqual(DEFAULT_BACKUP_SETTINGS)
    expect(
      sanitizeBackupSettings({ autoIntervalMinutes: 30, keepRecent: '5', keepDailyDays: 3.5 })
    ).toEqual({ ...DEFAULT_BACKUP_SETTINGS, autoIntervalMinutes: 30 })
  })

  it('accepte des valeurs valides', () => {
    expect(
      sanitizeBackupSettings({ autoIntervalMinutes: 5, keepRecent: 3, keepDailyDays: 0 })
    ).toEqual({ autoIntervalMinutes: 5, keepRecent: 3, keepDailyDays: 0 })
    for (const m of BACKUP_INTERVALS) {
      expect(sanitizeBackupSettings({ autoIntervalMinutes: m }).autoIntervalMinutes).toBe(m)
    }
  })

  it('refuse (au lieu de corriger) une modification invalide venue de l’interface', () => {
    expect(parseBackupPatch({ keepRecent: 20 })).toEqual({ keepRecent: 20 })
    expect(parseBackupPatch({})).toEqual({})
    for (const bad of [
      null,
      [],
      'x',
      { autoIntervalMinutes: 7 },
      { keepRecent: 2 },
      { keepRecent: 51 },
      { keepRecent: 10.5 },
      { keepDailyDays: -1 },
      { keepDailyDays: '14' }
    ]) {
      expect(() => parseBackupPatch(bad)).toThrowError(AppError)
    }
  })
})

describe('réglages de l’application : fichier', () => {
  it('lit les défauts si le fichier est absent ou corrompu', () => {
    const dir = tmpDir()
    expect(readAppSettings(join(dir, 'absent.json')).backup).toEqual(DEFAULT_BACKUP_SETTINGS)
    const broken = join(dir, 'settings.json')
    writeFileSync(broken, '{ pas du json')
    expect(readAppSettings(broken).backup).toEqual(DEFAULT_BACKUP_SETTINGS)
  })

  it('enregistre et fusionne les modifications, sans fichier temporaire', () => {
    const dir = tmpDir()
    const file = join(dir, 'settings.json')
    updateBackupSettings(file, { keepRecent: 20 })
    const next = updateBackupSettings(file, { autoIntervalMinutes: 30 })
    expect(next.backup).toEqual({
      ...DEFAULT_BACKUP_SETTINGS,
      keepRecent: 20,
      autoIntervalMinutes: 30
    })
    expect(readAppSettings(file)).toEqual(next)
    expect(existsSync(`${file}.partial`)).toBe(false)
    expect(JSON.parse(readFileSync(file, 'utf8')).backup.keepRecent).toBe(20)
  })
})

describe('sauvegardes : rétention réglable', () => {
  const autos = Array.from({ length: 12 }, (_, i) =>
    entry(`2026-06-01T${String(i).padStart(2, '0')}:00:00Z`)
  )
  const now = new Date('2026-06-01T23:00:00Z')

  it('garde par défaut les 10 plus récentes', () => {
    expect(selectBackupsToDelete(autos, now)).toHaveLength(2)
    expect(selectBackupsToDelete(autos, now, DEFAULT_RETENTION)).toHaveLength(2)
  })

  it('applique le nombre choisi', () => {
    const deleted = selectBackupsToDelete(autos, now, { autoRecent: 3, autoDailyDays: 0 })
    expect(deleted).toHaveLength(9)
    expect(deleted).not.toContain(autos[11]!.fileName)
  })

  it('« une par jour » protège la dernière copie de chaque jour', () => {
    const old = entry('2026-05-20T08:00:00Z')
    const same = entry('2026-05-20T09:00:00Z')
    const deleted = selectBackupsToDelete([old, same], now, { autoRecent: 0 + 3, autoDailyDays: 0 })
    // autoRecent 3 garde les deux (moins de 3 copies) : on vérifie plutôt avec 1.
    expect(deleted).toEqual([])
    const only1 = selectBackupsToDelete([old, same], now, { autoRecent: 1, autoDailyDays: 30 })
    expect(only1).toEqual([old.fileName])
    const noDaily = selectBackupsToDelete([old, same], now, { autoRecent: 1, autoDailyDays: 0 })
    expect(noDaily).toEqual([old.fileName])
  })

  it('createBackup applique la politique reçue', () => {
    const dir = tmpDir()
    const db = openDatabase(join(dir, 'p.db'))
    migrate(db)
    const backups = join(dir, 'backups')
    for (let i = 0; i < 6; i++) {
      createBackup(db, backups, 'auto', new Date(Date.UTC(2026, 5, 1, i)), {
        autoRecent: 3,
        autoDailyDays: 0
      })
    }
    expect(listBackups(backups)).toHaveLength(3)
    db.close()
  })
})

describe('vérification d’intégrité', () => {
  it('ne signale rien sur une base saine', () => {
    const db = openDatabase(join(tmpDir(), 'p.db'))
    migrate(db)
    const report = checkIntegrity(db, new Date('2026-06-01T10:00:00Z'))
    expect(report).toEqual({ ok: true, problems: [], checkedAt: '2026-06-01T10:00:00.000Z' })
    db.close()
  })

  it('signale une clé étrangère orpheline', () => {
    const db = openDatabase(join(tmpDir(), 'p.db'))
    migrate(db)
    db.exec('PRAGMA foreign_keys = OFF')
    db.exec(
      "INSERT INTO node (id, parent_id, kind, title, position, created_at, updated_at) VALUES (1, 999, 'scene', 'Orpheline', 0, 'x', 'x')"
    )
    const report = checkIntegrity(db)
    expect(report.ok).toBe(false)
    expect(report.problems.join(' ')).toContain('clé étrangère')
    db.close()
  })
})

describe('gestionnaire de projet : réglages de sauvegarde', () => {
  it('lit et modifie les réglages, et applique la rétention au projet ouvert', () => {
    const dir = tmpDir()
    const manager = new ProjectManager(join(dir, 'recents.json'), {
      settingsFile: join(dir, 'settings.json')
    })
    expect(manager.getSettings().backup).toEqual(DEFAULT_BACKUP_SETTINGS)
    const opened = manager.create(dir, SAMPLE_PROJECT)
    const next = manager.updateBackupSettings({ keepRecent: 3, keepDailyDays: 0 })
    expect(next.backup.keepRecent).toBe(3)
    const session = manager.requireSession()
    for (let i = 0; i < 6; i++) session.createBackup('auto')
    expect(session.listBackups().filter((b) => b.reason === 'auto').length).toBeLessThanOrEqual(3)
    expect(existsSync(join(opened.path, 'backups'))).toBe(true)
    expect(session.checkIntegrity().ok).toBe(true)
    manager.close()
  })

  it('refuse de modifier sans fichier de réglages', () => {
    const manager = new ProjectManager(join(tmpDir(), 'recents.json'))
    expect(() => manager.updateBackupSettings({ keepRecent: 5 })).toThrowError(AppError)
  })
})
