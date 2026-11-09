import type { TFunction } from 'i18next'
import {
  computePlanStats,
  dailyCsv,
  fillDays,
  resolvePeriod,
  sessionsCsv,
  summarizeSessions,
  toCsv
} from '@shared/stats-engine'
import { api, unwrap } from '@renderer/lib/api'
import { useProjectStore } from '@renderer/store/project-store'
import { useStatsStore } from '@renderer/store/stats-store'

export type CsvKind = 'daily' | 'sessions' | 'plan'

function headers(t: TFunction, key: string): string[] {
  return t(key, { returnObjects: true }) as unknown as string[]
}

/**
 * Construit le CSV demandé à partir des données affichées (même période, même unité) puis le
 * confie au processus principal, qui demande l'emplacement. Retourne le chemin ou null (annulé).
 */
export async function exportCsv(kind: CsvKind, t: TFunction): Promise<string | null> {
  const { overview, period, metric } = useStatsStore.getState()
  if (!overview) return null
  const range = resolvePeriod(period, overview.today, overview.days[0]?.day ?? null)
  const unit = metric === 'words' ? 'mots' : 'signes'
  const span = `${range.from}_${range.to}`

  let content: string
  let name: string
  if (kind === 'daily') {
    const points = fillDays(overview.days, range, metric)
    content = dailyCsv(points, headers(t, 'stats.csv.daily'))
    name = `${t('stats.csv.dailyName')}-${unit}-${span}`
  } else if (kind === 'sessions') {
    const rows = summarizeSessions(overview.sessions, range, metric).rows
    content = sessionsCsv(rows, headers(t, 'stats.csv.sessions'))
    name = `${t('stats.csv.sessionsName')}-${unit}-${span}`
  } else {
    const { nodes, statuses } = useProjectStore.getState()
    const plan = computePlanStats(nodes, statuses, '')
    content = toCsv([
      headers(t, 'stats.csv.plan'),
      ...plan.rows.map((r) => [
        t(`stats.plan.kind.${r.kind}`),
        r.depth,
        r.title,
        r.scenes,
        r.words,
        r.chars,
        r.goal
      ])
    ])
    name = `${t('stats.csv.planName')}-${overview.today}`
  }
  return unwrap(await api().stats.exportCsv({ fileName: `${name}.csv`, content }))
}
