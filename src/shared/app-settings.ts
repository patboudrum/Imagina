/** Réglages de l'application (communs à tous les projets), enregistrés dans le dossier utilisateur. */
import { DEFAULT_AI_SETTINGS, sanitizeAiSettings, type AiSettings } from './ai'
import { AppError } from './errors'

/** Intervalles proposés pour la sauvegarde automatique, en minutes. */
export const BACKUP_INTERVALS = [5, 10, 15, 30, 60] as const

export const BACKUP_LIMITS = {
  /** Nombre de sauvegardes automatiques récentes conservées. */
  keepRecent: { min: 3, max: 50 },
  /** Jours pendant lesquels on garde la dernière sauvegarde de chaque jour (0 = aucune). */
  keepDailyDays: { min: 0, max: 90 }
} as const

export interface BackupSettings {
  autoIntervalMinutes: number
  keepRecent: number
  keepDailyDays: number
}

export interface AppSettings {
  backup: BackupSettings
  ai: AiSettings
}

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  autoIntervalMinutes: 10,
  keepRecent: 10,
  keepDailyDays: 14
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  backup: { ...DEFAULT_BACKUP_SETTINGS },
  ai: { ...DEFAULT_AI_SETTINGS }
}

function intIn(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : fallback
}

/** Valide des réglages lus d'un fichier : toute valeur invalide retombe sur le défaut. */
export function sanitizeBackupSettings(raw: unknown): BackupSettings {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_BACKUP_SETTINGS
  const interval = v['autoIntervalMinutes']
  const L = BACKUP_LIMITS
  return {
    autoIntervalMinutes: (BACKUP_INTERVALS as readonly unknown[]).includes(interval)
      ? (interval as number)
      : d.autoIntervalMinutes,
    keepRecent: intIn(v['keepRecent'], L.keepRecent.min, L.keepRecent.max, d.keepRecent),
    keepDailyDays: intIn(
      v['keepDailyDays'],
      L.keepDailyDays.min,
      L.keepDailyDays.max,
      d.keepDailyDays
    )
  }
}

export function sanitizeAppSettings(raw: unknown): AppSettings {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return { backup: sanitizeBackupSettings(v['backup']), ai: sanitizeAiSettings(v['ai']) }
}

/** Validation stricte d'une modification demandée par l'interface (refus, jamais de correction muette). */
export function parseBackupPatch(raw: unknown): Partial<BackupSettings> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppError('invalid-input')
  }
  const v = raw as Record<string, unknown>
  const patch: Partial<BackupSettings> = {}
  const L = BACKUP_LIMITS
  if ('autoIntervalMinutes' in v) {
    const value = v['autoIntervalMinutes']
    if (!(BACKUP_INTERVALS as readonly unknown[]).includes(value)) {
      throw new AppError('invalid-input')
    }
    patch.autoIntervalMinutes = value as number
  }
  if ('keepRecent' in v) {
    patch.keepRecent = intStrict(v['keepRecent'], L.keepRecent.min, L.keepRecent.max)
  }
  if ('keepDailyDays' in v) {
    patch.keepDailyDays = intStrict(v['keepDailyDays'], L.keepDailyDays.min, L.keepDailyDays.max)
  }
  return patch
}

function intStrict(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new AppError('invalid-input')
  }
  return value
}

/** Résultat de la vérification d'intégrité d'un projet. */
export interface IntegrityReport {
  ok: boolean
  /** Messages techniques de SQLite (20 au plus), vides si tout va bien. */
  problems: string[]
  checkedAt: string
}
