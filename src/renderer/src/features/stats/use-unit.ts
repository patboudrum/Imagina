import { useTranslation } from 'react-i18next'
import type { StatsMetric } from '@shared/stats'

/** Nom de l'unité choisie, en minuscules : « mots » / « signes ». */
export function useUnit(metric: StatsMetric): string {
  const { t } = useTranslation()
  return t(metric === 'words' ? 'stats.filters.words' : 'stats.filters.chars').toLowerCase()
}
