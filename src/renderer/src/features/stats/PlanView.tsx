import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, FileText, Layers } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { NodeKind } from '@shared/project'
import { computePlanStats, type StatusShare } from '@shared/stats-engine'
import { ProgressBar } from '@renderer/components/ProgressBar'
import { formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { useStatsStore } from '@renderer/store/stats-store'
import { ChartCard } from './ChartCard'
import { readableOn } from './color'
import { useUnit } from './use-unit'

const MIN_LABEL_SHARE = 0.09
/** Gris neutre des éléments sans statut (même teinte que le statut « Idée » par défaut), avec texte sombre. */
const NO_STATUS_COLOR = '#9a8f80'
const KIND_ICONS: Record<NodeKind, LucideIcon> = {
  part: Layers,
  chapter: BookOpen,
  scene: FileText
}

function StatusBar({
  shares,
  total
}: {
  shares: readonly StatusShare[]
  total: number
}): React.JSX.Element {
  const { t } = useTranslation()
  const metric = useStatsStore((s) => s.metric)
  const unit = useUnit(metric)
  const visible = shares.filter((s) => s.words > 0)
  const summary = shares
    .map(
      (s) =>
        `${s.name} : ${formatNumber(s.words)} ${unit}, ${t('stats.plan.leaves', { count: s.leaves })}`
    )
    .join(' ; ')
  return (
    <div data-testid="status-chart">
      <div className="segbar" role="img" aria-label={summary}>
        {visible.map((s) => {
          const share = total > 0 ? s.words / total : 0
          const color = s.color || NO_STATUS_COLOR
          return (
            <div
              key={s.statusId ?? 'none'}
              className="segbar__part"
              style={{
                flexGrow: s.words,
                background: color,
                color: readableOn(s.color || NO_STATUS_COLOR)
              }}
              title={`${s.name} : ${formatNumber(s.words)} ${unit} (${Math.round(share * 100)} %)`}
            >
              {share >= MIN_LABEL_SHARE ? `${Math.round(share * 100)} %` : ''}
            </div>
          )
        })}
      </div>
      <ul className="legend">
        {shares.map((s) => (
          <li key={s.statusId ?? 'none'}>
            <span
              className="legend__swatch"
              style={{ background: s.color || NO_STATUS_COLOR }}
              aria-hidden="true"
            />
            {s.name}
          </li>
        ))}
      </ul>
    </div>
  )
}

function StatusTable({
  shares,
  total
}: {
  shares: readonly StatusShare[]
  total: number
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="stat-table-wrap">
      <table className="stat-table" data-testid="status-table">
        <thead>
          <tr>
            <th scope="col">{t('stats.plan.status')}</th>
            <th scope="col" className="num">
              {t('stats.plan.scenes')}
            </th>
            <th scope="col" className="num">
              {t('stats.plan.words')}
            </th>
            <th scope="col" className="num">
              {t('stats.plan.share')}
            </th>
          </tr>
        </thead>
        <tbody>
          {shares.map((s) => (
            <tr key={s.statusId ?? 'none'}>
              <th scope="row">{s.name}</th>
              <td className="num">{formatNumber(s.leaves)}</td>
              <td className="num">{formatNumber(s.words)}</td>
              <td className="num">{total > 0 ? Math.round((s.words / total) * 100) : 0} %</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function KindIcon({ kind, label }: { kind: NodeKind; label: string }): React.JSX.Element {
  const Icon = KIND_ICONS[kind]
  return (
    <>
      <Icon size={14} className="plan-row__icon" aria-hidden="true" />
      <span className="sr-only">{label} : </span>
    </>
  )
}

/** Répartition des mots par statut, puis chapitres et scènes avec leurs objectifs. */
export function PlanView(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const metric = useStatsStore((s) => s.metric)
  const unit = useUnit(metric)
  const plan = useMemo(
    () => computePlanStats(nodes, statuses, t('stats.plan.noStatus')),
    [nodes, statuses, t]
  )
  const statusById = new Map(statuses.map((s) => [s.id, s]))
  const valueOf = (r: { words: number; chars: number }): number =>
    metric === 'words' ? r.words : r.chars
  const total = metric === 'words' ? plan.words : plan.chars

  if (plan.rows.length === 0) {
    return (
      <div className="empty-state" data-testid="plan-empty">
        <p className="empty-state__text">{t('stats.plan.empty')}</p>
      </div>
    )
  }

  const shareTotal = plan.byStatus.reduce((n, s) => n + s.words, 0)

  return (
    <div className="stats-view" data-testid="stats-plan">
      <ChartCard
        testId="card-status"
        title={t('stats.plan.statusTitle')}
        subtitle={t('stats.plan.statusHint')}
        chart={<StatusBar shares={plan.byStatus} total={shareTotal} />}
        table={<StatusTable shares={plan.byStatus} total={shareTotal} />}
      />

      <section className="stat-card" aria-label={t('stats.plan.tableTitle')}>
        <header className="stat-card__head">
          <h3 className="stat-card__title">{t('stats.plan.tableTitle')}</h3>
          <p className="stat-card__sub">
            {t('stats.plan.total')} : {formatNumber(total)} {unit}
          </p>
        </header>
        <div className="stat-table-wrap stat-table-wrap--tall">
          <table className="stat-table" data-testid="plan-table">
            <thead>
              <tr>
                <th scope="col">{t('stats.plan.item')}</th>
                <th scope="col" className="num">
                  {t(metric === 'words' ? 'stats.filters.words' : 'stats.filters.chars')}
                </th>
                <th scope="col" className="num">
                  {t('stats.plan.share')}
                </th>
                <th scope="col" aria-hidden="true" />
                <th scope="col">{t('stats.plan.goal')}</th>
                <th scope="col">{t('stats.plan.status')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.rows.map((r) => {
                const value = valueOf(r)
                const share = total > 0 ? value / total : 0
                const status = r.statusId !== null ? statusById.get(r.statusId) : undefined
                return (
                  <tr key={r.id} className={`plan-row plan-row--${r.kind}`}>
                    <th
                      scope="row"
                      style={{ paddingLeft: `calc(var(--space-3) + ${r.depth} * var(--space-4))` }}
                    >
                      <KindIcon kind={r.kind} label={t(`stats.plan.kind.${r.kind}`)} />
                      {r.title.trim() === '' ? t('stats.plan.untitled') : r.title}
                    </th>
                    <td className="num">{formatNumber(value)}</td>
                    <td className="num">{Math.round(share * 100)} %</td>
                    <td className="plan-row__bar" aria-hidden="true">
                      <span style={{ width: `${Math.max(share > 0 ? 2 : 0, share * 100)}%` }} />
                    </td>
                    <td className="plan-row__goal">
                      {r.goal !== null && metric === 'words' ? (
                        <>
                          <ProgressBar
                            ratio={Math.min(1, r.words / r.goal)}
                            reached={r.words >= r.goal}
                            label={r.title}
                          />
                          <span>
                            {formatNumber(r.words)} / {formatNumber(r.goal)}
                          </span>
                        </>
                      ) : null}
                    </td>
                    <td>
                      {status && (
                        <span className="status-chip">
                          <span
                            className="legend__swatch"
                            style={{ background: status.color }}
                            aria-hidden="true"
                          />
                          {status.name}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
