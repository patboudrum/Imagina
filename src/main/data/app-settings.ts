import { readFileSync } from 'node:fs'
import {
  sanitizeAppSettings,
  sanitizeBackupSettings,
  type AppSettings,
  type BackupSettings
} from '@shared/app-settings'
import { writeFileAtomic } from './atomic-file'

/** Lecture tolérante : un fichier absent ou corrompu donne les réglages par défaut. */
export function readAppSettings(file: string): AppSettings {
  try {
    return sanitizeAppSettings(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return sanitizeAppSettings(null)
  }
}

/** Fusionne une modification de la sauvegarde et l'enregistre (écriture atomique). */
export function updateBackupSettings(file: string, patch: Partial<BackupSettings>): AppSettings {
  const current = readAppSettings(file)
  const next: AppSettings = {
    ...current,
    backup: sanitizeBackupSettings({ ...current.backup, ...patch })
  }
  writeFileAtomic(file, JSON.stringify(next, null, 2))
  return next
}
