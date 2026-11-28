import { create } from 'zustand'
import type { AppSettings, BackupSettings, IntegrityReport } from '@shared/app-settings'
import type { BackupInfo } from '@shared/project'
import { AppError } from '@shared/errors'
import { api, unwrap } from '@renderer/lib/api'

export const SETTINGS_CATEGORIES = [
  'appearance',
  'editor',
  'focus',
  'correction',
  'ai',
  'backups',
  'shortcuts',
  'about'
] as const
export type SettingsCategory = (typeof SETTINGS_CATEGORIES)[number]

export interface SettingsStoreState {
  category: SettingsCategory
  /** Réglages de l'application enregistrés par le processus principal (null avant le chargement). */
  app: AppSettings | null
  backups: BackupInfo[]
  integrity: IntegrityReport | null
  busy: 'integrity' | 'backup' | null
  errorCode: string | null

  setCategory: (category: SettingsCategory) => void
  load: () => Promise<void>
  loadBackups: () => Promise<void>
  setBackup: (patch: Partial<BackupSettings>) => Promise<void>
  createBackup: () => Promise<void>
  openBackupFolder: () => Promise<void>
  checkIntegrity: () => Promise<void>
  reset: () => void
}

const codeOf = (error: unknown): string => (error instanceof AppError ? error.code : 'unknown')

export const useSettingsStore = create<SettingsStoreState>()((set, get) => ({
  category: 'appearance',
  app: null,
  backups: [],
  integrity: null,
  busy: null,
  errorCode: null,

  setCategory: (category) => set({ category, errorCode: null }),

  load: async () => {
    try {
      set({ app: unwrap(await api().settings.get()), errorCode: null })
    } catch (error) {
      set({ errorCode: codeOf(error) })
    }
  },

  loadBackups: async () => {
    try {
      set({ backups: unwrap(await api().backups.list()) })
    } catch {
      set({ backups: [] })
    }
  },

  setBackup: async (patch) => {
    try {
      set({ app: unwrap(await api().settings.setBackup(patch)), errorCode: null })
    } catch (error) {
      set({ errorCode: codeOf(error) })
    }
  },

  createBackup: async () => {
    set({ busy: 'backup', errorCode: null })
    try {
      unwrap(await api().backups.create())
      await get().loadBackups()
    } catch (error) {
      set({ errorCode: codeOf(error) })
    } finally {
      set({ busy: null })
    }
  },

  openBackupFolder: async () => {
    try {
      unwrap(await api().backups.openFolder())
    } catch (error) {
      set({ errorCode: codeOf(error) })
    }
  },

  checkIntegrity: async () => {
    set({ busy: 'integrity', errorCode: null, integrity: null })
    try {
      set({ integrity: unwrap(await api().checkIntegrity()) })
    } catch (error) {
      set({ errorCode: codeOf(error) })
    } finally {
      set({ busy: null })
    }
  },

  reset: () => set({ backups: [], integrity: null, busy: null, errorCode: null })
}))
