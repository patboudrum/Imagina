import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { AppError, type ErrorCode } from '@shared/errors'
import {
  isDay,
  isStatsMetric,
  type StatsMetric,
  type StatsOverview,
  type TextScope,
  type TextStats
} from '@shared/stats'
import { PERIOD_KINDS, type Period, type PeriodKind } from '@shared/stats-engine'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'

export const STATS_VIEWS = ['writing', 'plan', 'text'] as const
export type StatsView = (typeof STATS_VIEWS)[number]

function isStatsView(value: unknown): value is StatsView {
  return typeof value === 'string' && (STATS_VIEWS as readonly string[]).includes(value)
}

function isPeriodKind(value: unknown): value is PeriodKind {
  return typeof value === 'string' && (PERIOD_KINDS as readonly string[]).includes(value)
}

export interface StatsState {
  view: StatsView
  metric: StatsMetric
  period: Period
  overview: StatsOverview | null
  /** Vrai pendant un chargement : les graphiques gardent l'affichage précédent, estompé. */
  loading: boolean
  errorCode: ErrorCode | null

  textScope: TextScope
  text: TextStats | null
  textLoading: boolean
  showRepeats: boolean

  setView: (view: StatsView) => void
  setMetric: (metric: StatsMetric) => void
  setPeriod: (period: Period) => void
  setShowRepeats: (show: boolean) => void
  /** Relit le journal d'écriture (après avoir écrit ce qui est en attente). */
  load: () => Promise<void>
  setTextScope: (scope: TextScope) => void
  loadText: () => Promise<void>
  setDeadline: (day: string | null) => Promise<void>
  clearError: () => void
  reset: () => void
}

// Réponses tardives ignorées : seule la dernière requête de chaque sorte compte.
let overviewRequest = 0
let textRequest = 0

function codeOf(error: unknown): ErrorCode {
  return error instanceof AppError ? error.code : 'unknown'
}

const initial = {
  overview: null as StatsOverview | null,
  loading: false,
  errorCode: null as ErrorCode | null,
  textScope: { kind: 'project' } as TextScope,
  text: null as TextStats | null,
  textLoading: false
}

export const useStatsStore = create<StatsState>()(
  persist(
    (set, get) => ({
      view: 'writing',
      metric: 'words',
      period: { kind: '30d' },
      showRepeats: false,
      ...initial,

      setView: (view) => set({ view }),
      setMetric: (metric) => set({ metric }),
      setPeriod: (period) => set({ period }),
      setShowRepeats: (showRepeats) => set({ showRepeats }),
      clearError: () => set({ errorCode: null }),

      load: async () => {
        const request = ++overviewRequest
        set({ loading: true })
        try {
          await flushAll()
          const overview = unwrap(await api().stats.overview())
          if (request === overviewRequest) set({ overview, loading: false, errorCode: null })
        } catch (error) {
          if (request === overviewRequest) set({ loading: false, errorCode: codeOf(error) })
        }
      },

      setTextScope: (textScope) => set({ textScope }),

      loadText: async () => {
        const request = ++textRequest
        set({ textLoading: true })
        try {
          await flushAll()
          const text = unwrap(await api().stats.text(get().textScope))
          if (request === textRequest) set({ text, textLoading: false, errorCode: null })
        } catch (error) {
          if (request === textRequest) set({ textLoading: false, errorCode: codeOf(error) })
        }
      },

      setDeadline: async (day) => {
        try {
          const deadline = unwrap(await api().stats.setDeadline(day))
          const overview = get().overview
          if (overview) set({ overview: { ...overview, deadline } })
        } catch (error) {
          set({ errorCode: codeOf(error) })
        }
      },

      reset: () => {
        overviewRequest++
        textRequest++
        set({ ...initial })
      }
    }),
    {
      name: 'imagina-stats',
      version: 1,
      partialize: (s) => ({
        view: s.view,
        metric: s.metric,
        period: s.period,
        showRepeats: s.showRepeats
      }),
      // Valide les données lues : un stockage corrompu ne doit jamais casser l'affichage.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<StatsState>
        const period = p.period
        const validPeriod: Period | null =
          period && isPeriodKind(period.kind)
            ? period.kind === 'custom'
              ? isDay(period.from) && isDay(period.to)
                ? { kind: 'custom', from: period.from, to: period.to }
                : null
              : { kind: period.kind }
            : null
        return {
          ...current,
          view: isStatsView(p.view) ? p.view : current.view,
          metric: isStatsMetric(p.metric) ? p.metric : current.metric,
          period: validPeriod ?? current.period,
          showRepeats: typeof p.showRepeats === 'boolean' ? p.showRepeats : current.showRepeats
        }
      }
    }
  )
)
