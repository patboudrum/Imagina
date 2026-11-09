import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, CircleAlert, X } from 'lucide-react'
import { addDays, computeProjection, daysBetween, recentPace } from '@shared/stats-engine'
import type { StatsOverview } from '@shared/stats'
import { ProgressBar } from '@renderer/components/ProgressBar'
import { formatDay, formatNumber } from '@renderer/lib/format'
import { parseGoalInput } from '@renderer/lib/goals'
import { useProjectStore } from '@renderer/store/project-store'
import { useStatsStore } from '@renderer/store/stats-store'

function NumberField({
  id,
  label,
  value,
  onCommit
}: {
  id: string
  label: string
  value: number | null
  onCommit: (value: number | null) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? '' : formatNumber(value))
  const invalid = draft !== null && parseGoalInput(draft) === undefined
  const commit = (): void => {
    if (draft === null) return
    const parsed = parseGoalInput(draft)
    setDraft(null)
    if (parsed !== undefined && parsed !== value) onCommit(parsed)
  }
  return (
    <div className="stat-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="goal__input"
        inputMode="numeric"
        value={shown}
        placeholder={t('goals.none')}
        aria-invalid={invalid}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setDraft(null)
        }}
      />
    </div>
  )
}

/** Objectif du projet : progression, fin estimée au rythme récent, date limite. */
export function GoalCard({ overview }: { overview: StatsOverview }): React.JSX.Element {
  const { t } = useTranslation()
  const goal = useProjectStore((s) => s.project?.meta.wordGoal ?? null)
  const total = useProjectStore((s) => s.projectWordCount)
  const dailyGoal = useProjectStore((s) => s.dailyGoal)
  const setProjectWordGoal = useProjectStore((s) => s.setProjectWordGoal)
  const setDailyGoal = useProjectStore((s) => s.setDailyGoal)
  const setDeadline = useStatsStore((s) => s.setDeadline)

  const pace = recentPace(overview.days, overview.today, 'words')
  const p = computeProjection({
    total,
    goal,
    deadline: overview.deadline,
    today: overview.today,
    pace
  })
  const percent = Math.round(p.ratio * 100)
  const rounded = (v: number): string => formatNumber(Math.max(1, Math.round(v)))

  let status: { icon: React.JSX.Element; tone: string; title: string; text: string } | null = null
  if (p.state === 'reached') {
    status = {
      icon: <CheckCircle2 size={18} aria-hidden="true" />,
      tone: 'good',
      title: t('stats.goal.reached'),
      text: ''
    }
  } else if (p.state === 'on-track' && p.estimatedDay) {
    status = {
      icon: <CheckCircle2 size={18} aria-hidden="true" />,
      tone: 'good',
      title: t('stats.goal.onTrack'),
      text: t('stats.goal.onTrackText', { date: formatDay(p.estimatedDay) })
    }
  } else if (p.state === 'late' && p.estimatedDay) {
    status = {
      icon: <AlertTriangle size={18} aria-hidden="true" />,
      tone: 'warn',
      title: t('stats.goal.late'),
      text: t('stats.goal.lateText', {
        date: formatDay(p.estimatedDay),
        required: rounded(p.requiredPace ?? 0)
      })
    }
  } else if (p.state === 'overdue' && p.deadline) {
    status = {
      icon: <CircleAlert size={18} aria-hidden="true" />,
      tone: 'bad',
      title: t('stats.goal.overdue'),
      text: t('stats.goal.overdueText', { count: daysBetween(p.deadline, overview.today) })
    }
  } else if (p.state === 'estimate' && p.estimatedDay) {
    status = {
      icon: <CheckCircle2 size={18} aria-hidden="true" />,
      tone: 'info',
      title: t('stats.goal.estimate', { date: formatDay(p.estimatedDay) }),
      text: t('stats.goal.pace', { value: rounded(pace) })
    }
  } else if (p.state === 'no-pace') {
    status = {
      icon: <CircleAlert size={18} aria-hidden="true" />,
      tone: 'info',
      title: t('stats.goal.estimateNone'),
      text: ''
    }
  }

  return (
    <section
      className="stat-card stat-goal"
      aria-label={t('stats.goal.title')}
      data-testid="stats-goal"
    >
      <div className="stat-goal__main">
        {goal === null ? (
          <>
            <h3 className="stat-card__title">{t('stats.goal.title')}</h3>
            <p className="stat-card__sub">{t('stats.goal.noGoalHint')}</p>
          </>
        ) : (
          <>
            <div className="hero" data-testid="goal-percent">
              {p.ratio > 0 && percent === 0 ? '< 1' : percent}&nbsp;%
            </div>
            <div className="stat-goal__bar">
              <p className="stat-goal__figures">
                {t('stats.goal.progress', {
                  total: formatNumber(total),
                  goal: formatNumber(goal),
                  unit: t('stats.filters.words').toLowerCase()
                })}
              </p>
              <ProgressBar
                ratio={p.ratio}
                reached={p.state === 'reached'}
                label={t('stats.goal.title')}
              />
              {p.remaining > 0 && (
                <p className="stat-card__sub">
                  {t('stats.goal.remaining', {
                    formatted: formatNumber(p.remaining),
                    unit: t('stats.filters.words').toLowerCase()
                  })}
                </p>
              )}
            </div>
          </>
        )}
        {status && (
          <div
            className={`stat-status stat-status--${status.tone}`}
            role="status"
            data-testid="goal-status"
            data-state={p.state}
          >
            {status.icon}
            <div>
              <strong>{status.title}</strong>
              {status.text && <span className="stat-status__text">{status.text}</span>}
            </div>
          </div>
        )}
      </div>

      <div className="stat-goal__fields">
        <NumberField
          id="stats-goal-project"
          label={t('stats.goal.setGoal')}
          value={goal}
          onCommit={(v) => void setProjectWordGoal(v)}
        />
        <NumberField
          id="stats-goal-daily"
          label={t('stats.goal.setDaily')}
          value={dailyGoal}
          onCommit={(v) => void setDailyGoal(v)}
        />
        <div className="stat-field">
          <label htmlFor="stats-deadline">{t('stats.goal.deadline')}</label>
          <div className="stat-field__row">
            <input
              id="stats-deadline"
              type="date"
              className="goal__input"
              value={overview.deadline ?? ''}
              min={addDays(overview.today, -3650)}
              onChange={(e) => void setDeadline(e.target.value === '' ? null : e.target.value)}
            />
            {overview.deadline && (
              <button
                type="button"
                className="btn btn--ghost stat-field__clear"
                onClick={() => void setDeadline(null)}
                aria-label={t('stats.goal.clearDeadline')}
                title={t('stats.goal.clearDeadline')}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          {overview.deadline && p.daysLeft !== null && p.daysLeft > 0 && p.state !== 'reached' && (
            <span className="stat-card__sub">
              {p.daysLeft === 1
                ? t('stats.goal.lastDay')
                : t('stats.goal.daysLeft', { count: p.daysLeft })}
              {p.requiredPace !== null &&
                ` · ${t('stats.goal.requiredPace', { value: rounded(p.requiredPace) })}`}
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
