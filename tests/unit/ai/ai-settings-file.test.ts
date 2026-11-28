// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_SETTINGS } from '@shared/ai'
import {
  readAppSettings,
  updateAiSettings,
  updateBackupSettings
} from '../../../src/main/data/app-settings'
import { ProjectManager } from '../../../src/main/project-manager'
import { ProjectSession } from '../../../src/main/data/project-session'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from '../data/helpers'

registerTmpCleanup()

describe('IA : réglages enregistrés', () => {
  it('sans fichier : défauts, IA coupée', () => {
    const file = join(tmpDir(), 'settings.json')
    expect(readAppSettings(file).ai).toEqual(DEFAULT_AI_SETTINGS)
  })

  it('une modification de l’IA et une de la sauvegarde ne s’écrasent pas', () => {
    const file = join(tmpDir(), 'settings.json')
    updateAiSettings(file, { enabled: true, ollamaModel: 'llama3' })
    updateBackupSettings(file, { keepRecent: 20 })
    const settings = readAppSettings(file)
    expect(settings.ai).toMatchObject({ enabled: true, ollamaModel: 'llama3' })
    expect(settings.backup.keepRecent).toBe(20)
    updateAiSettings(file, { remoteConsent: true })
    expect(readAppSettings(file).backup.keepRecent).toBe(20)
  })

  it('un ancien fichier (sans section « ai ») reste lisible', () => {
    const file = join(tmpDir(), 'settings.json')
    writeFileSync(file, JSON.stringify({ backup: { autoIntervalMinutes: 30 } }))
    const settings = readAppSettings(file)
    expect(settings.backup.autoIntervalMinutes).toBe(30)
    expect(settings.ai).toEqual(DEFAULT_AI_SETTINGS)
  })

  it("aucune clé d'API n'est jamais écrite dans les réglages", () => {
    const file = join(tmpDir(), 'settings.json')
    updateAiSettings(file, { enabled: true, provider: 'openrouter', openrouterModel: 'a/b' })
    expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')).ai).sort()).toEqual(
      ['enabled', 'ollamaModel', 'ollamaUrl', 'openrouterModel', 'provider', 'remoteConsent'].sort()
    )
  })

  it('le gestionnaire de projets relaie la modification', () => {
    const dir = tmpDir()
    const manager = new ProjectManager(join(dir, 'recents.json'), {
      settingsFile: join(dir, 'settings.json')
    })
    expect(manager.updateAiSettings({ enabled: true }).ai.enabled).toBe(true)
    expect(manager.getSettings().ai.enabled).toBe(true)
    expect(() =>
      new ProjectManager(join(dir, 'r2.json')).updateAiSettings({ enabled: true })
    ).toThrow()
  })
})

describe('IA : réglage du projet', () => {
  it('autorisée par défaut ; la coupure est enregistrée dans le projet', () => {
    const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    const { dir } = session
    expect(session.isAiEnabled()).toBe(true)
    session.setAiEnabled(false)
    expect(session.isAiEnabled()).toBe(false)
    session.close()
    const again = ProjectSession.open(dir)
    expect(again.isAiEnabled()).toBe(false)
    again.close()
  })
})
