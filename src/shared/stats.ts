/** Types, limites et validations des statistiques (phase 10), partagés main / interface / tests. */

export type StatsMetric = 'words' | 'chars'
export const STATS_METRICS: readonly StatsMetric[] = ['words', 'chars']

export function isStatsMetric(value: unknown): value is StatsMetric {
  return typeof value === 'string' && (STATS_METRICS as readonly string[]).includes(value)
}

/** Écrit un jour donné (jour local de l'auteur, AAAA-MM-JJ) : le journal d'écriture. */
export interface DailyEntry {
  day: string
  wordsAdded: number
  wordsRemoved: number
  charsAdded: number
  charsRemoved: number
}

/** Séance d'écriture : une suite d'enregistrements séparés par des pauses courtes. */
export interface WritingSessionRecord {
  id: number
  /** Jour local du début de la séance. */
  day: string
  startedAt: string
  endedAt: string
  /** Temps d'écriture actif, en secondes (les longues pauses ne comptent pas). */
  activeSeconds: number
  wordsAdded: number
  wordsRemoved: number
  charsAdded: number
  charsRemoved: number
}

/** Tout ce que l'interface lit pour les graphiques d'écriture. */
export interface StatsOverview {
  /** Jour local d'aujourd'hui, selon l'horloge du processus principal. */
  today: string
  days: DailyEntry[]
  /** Les séances les plus récentes (au plus `STATS_LIMITS.sessions`). */
  sessions: WritingSessionRecord[]
  /** Date limite du projet (AAAA-MM-JJ) ou null. */
  deadline: string | null
  wordGoal: number | null
  dailyGoal: number | null
  projectWords: number
}

/** Ce que l'analyse du texte couvre : tout le manuscrit, ou un chapitre / une scène / une partie. */
export type TextScope = { kind: 'project' } | { kind: 'node'; id: number }

export interface FrequentWord {
  word: string
  count: number
}

/** Mot répété à faible distance (écho) : nombre de rapprochements et exemple. */
export interface EchoWord {
  word: string
  /** Nombre de paires d'occurrences proches. */
  pairs: number
  /** Nombre total d'occurrences dans le périmètre. */
  count: number
}

export interface RepeatedPhrase {
  phrase: string
  count: number
}

export interface TextStats {
  /** Textes (scènes) analysés. */
  scenes: number
  /** Vrai si le texte dépasse `STATS_LIMITS.textChars` : seul le début est analysé. */
  truncated: boolean
  words: number
  chars: number
  charsNoSpaces: number
  paragraphs: number
  sentences: number
  /** Mots par phrase (0 sans phrase). */
  averageSentenceWords: number
  longestSentenceWords: number
  /** Mots différents / mots (0 à 1) ; 0 sans mot. */
  vocabularyRatio: number
  readingMinutes: number
  /** Mots les plus fréquents, mots-outils écartés. */
  frequentWords: FrequentWord[]
  /** Mots fréquents proches les uns des autres. */
  echoes: EchoWord[]
  /** Groupes de trois mots répétés. */
  phrases: RepeatedPhrase[]
}

export const STATS_LIMITS = {
  /** Séances renvoyées à l'interface. */
  sessions: 1000,
  /** Plus longue période personnalisée, en jours. */
  customDays: 3660,
  /** Mots fréquents / échos / expressions listés. */
  listSize: 20,
  /** Nombre minimum d'occurrences pour qu'un mot figure parmi les plus fréquents. */
  minFrequent: 2,
  /** Distance (en mots) sous laquelle deux occurrences du même mot sont un écho. */
  echoWindow: 40,
  /** Texte analysé au plus (caractères) : au-delà, le début seulement. */
  textChars: 12_000_000
} as const

/** Jour valide AAAA-MM-JJ (calendrier réel : le 30 février n'existe pas). */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const y = Number(value.slice(0, 4))
  const m = Number(value.slice(5, 7))
  const d = Number(value.slice(8, 10))
  if (y < 1900 || y > 2999) return false
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}
