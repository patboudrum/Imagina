import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpen, HardDriveDownload, ShieldCheck } from 'lucide-react'
import { BACKUP_INTERVALS, BACKUP_LIMITS } from '@shared/app-settings'
import { formatDateTime, formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { useSettingsStore } from '@renderer/store/settings-store'
import { SettingRow } from './SettingRow'

const RECENT_CHOICES = [5, 10, 20, 30, 50]
const DAILY_CHOICES = [0, 7, 14, 30, 60, 90]

/** Les choix usuels, plus la valeur actuelle si elle n'en fait pas partie (fichier modifié à la main). */
function withCurrent(choices: readonly number[], current: number): number[] {
  return choices.includes(current) ? [...choices] : [...choices, current].sort((a, b) => a - b)
}

/** Sauvegardes (intervalle, conservation, dossier) et vérification d'intégrité du projet ouvert. */
export function BackupsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const app = useSettingsStore((s) => s.app)
  const backups = useSettingsStore((s) => s.backups)
  const integrity = useSettingsStore((s) => s.integrity)
  const busy = useSettingsStore((s) => s.busy)
  const setBackup = useSettingsStore((s) => s.setBackup)
  const createBackup = useSettingsStore((s) => s.createBackup)
  const openFolder = useSettingsStore((s) => s.openBackupFolder)
  const checkIntegrity = useSettingsStore((s) => s.checkIntegrity)
  const loadBackups = useSettingsStore((s) => s.loadBackups)
  const hasProject = useProjectStore((s) => s.project !== null)

  useEffect(() => {
    if (hasProject) void loadBackups()
  }, [hasProject, loadBackups])

  const settings = app?.backup
  const last = backups[0]
  const L = BACKUP_LIMITS
  return (
    <>
      <section className="settings-card" aria-labelledby="settings-backups">
        <h2 id="settings-backups" className="settings-card__title">
          {t('settings.backups.title')}
        </h2>
        <p className="settings-card__intro">{t('settings.backups.intro')}</p>

        <SettingRow
          htmlFor="set-bk-interval"
          label={t('settings.backups.interval')}
          hint={t('settings.backups.intervalHint')}
        >
          <select
            id="set-bk-interval"
            value={settings?.autoIntervalMinutes ?? ''}
            disabled={!settings}
            data-testid="settings-bk-interval"
            onChange={(e) => void setBackup({ autoIntervalMinutes: Number(e.target.value) })}
          >
            {settings &&
              withCurrent(BACKUP_INTERVALS, settings.autoIntervalMinutes).map((m) => (
                <option key={m} value={m}>
                  {t('settings.backups.minutes', { count: m })}
                </option>
              ))}
          </select>
        </SettingRow>
        <SettingRow
          htmlFor="set-bk-recent"
          label={t('settings.backups.keepRecent')}
          hint={t('settings.backups.keepRecentHint')}
        >
          <select
            id="set-bk-recent"
            value={settings?.keepRecent ?? ''}
            disabled={!settings}
            data-testid="settings-bk-recent"
            onChange={(e) => void setBackup({ keepRecent: Number(e.target.value) })}
          >
            {settings &&
              withCurrent(RECENT_CHOICES, settings.keepRecent)
                .filter((n) => n >= L.keepRecent.min && n <= L.keepRecent.max)
                .map((n) => (
                  <option key={n} value={n}>
                    {formatNumber(n)}
                  </option>
                ))}
          </select>
        </SettingRow>
        <SettingRow
          htmlFor="set-bk-daily"
          label={t('settings.backups.keepDaily')}
          hint={t('settings.backups.keepDailyHint')}
        >
          <select
            id="set-bk-daily"
            value={settings?.keepDailyDays ?? ''}
            disabled={!settings}
            data-testid="settings-bk-daily"
            onChange={(e) => void setBackup({ keepDailyDays: Number(e.target.value) })}
          >
            {settings &&
              withCurrent(DAILY_CHOICES, settings.keepDailyDays).map((d) => (
                <option key={d} value={d}>
                  {d === 0
                    ? t('settings.backups.noDaily')
                    : t('settings.backups.days', { count: d })}
                </option>
              ))}
          </select>
        </SettingRow>
        <p className="settings-note">{t('settings.backups.retentionNote')}</p>
      </section>

      <section className="settings-card" aria-labelledby="settings-project">
        <h2 id="settings-project" className="settings-card__title">
          {t('settings.project.title')}
        </h2>
        {!hasProject ? (
          <p className="settings-card__intro">{t('settings.project.needsProject')}</p>
        ) : (
          <>
            <SettingRow
              label={t('settings.project.copies')}
              hint={
                last
                  ? t('settings.project.lastBackup', {
                      date: formatDateTime(last.createdAt),
                      count: backups.length
                    })
                  : t('settings.project.noBackup')
              }
            >
              <div className="settings-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busy !== null}
                  onClick={() => void createBackup()}
                  data-testid="settings-backup-now"
                >
                  <HardDriveDownload size={16} aria-hidden="true" />
                  {t('settings.project.backupNow')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void openFolder()}
                  data-testid="settings-open-backups"
                >
                  <FolderOpen size={16} aria-hidden="true" />
                  {t('settings.project.openFolder')}
                </button>
              </div>
            </SettingRow>

            <SettingRow
              label={t('settings.project.integrity')}
              hint={t('settings.project.integrityHint')}
            >
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                onClick={() => void checkIntegrity()}
                data-testid="settings-check-integrity"
              >
                <ShieldCheck size={16} aria-hidden="true" />
                {busy === 'integrity'
                  ? t('settings.project.checking')
                  : t('settings.project.checkIntegrity')}
              </button>
            </SettingRow>
            <div role="status" data-testid="settings-integrity-result">
              {integrity?.ok && (
                <p className="settings-result settings-result--ok">
                  {t('settings.project.integrityOk', { date: formatDateTime(integrity.checkedAt) })}
                </p>
              )}
              {integrity && !integrity.ok && (
                <div className="settings-result settings-result--bad">
                  <p>{t('settings.project.integrityBad')}</p>
                  <ul>
                    {integrity.problems.map((p, i) => (
                      <li key={i}>
                        <code>{p}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </>
  )
}
