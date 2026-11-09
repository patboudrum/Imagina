/**
 * Moteur PUR des statistiques (phase 10) : séries par jour, cumul, séries de jours consécutifs,
 * moyennes, calendrier de chaleur, estimation de fin, séances, répartition du plan, CSV.
 * Aucune dépendance (ni base, ni interface) : testé seul. Les jours sont des chaînes AAAA-MM-JJ
 * (jour local de l'auteur) ; les calculs de calendrier passent par UTC, donc insensibles aux
 * changements d'heure.
 */
import type { NodeKind, NodeSummary, ProjectStatus } from './project'
import {
  STATS_LIMITS,
  isDay,
  type DailyEntry,
  type StatsMetric,
  type WritingSessionRecord
} from './stats'

// ───────────────────────── Calendrier ─────────────────────────

const DAY_MS = 86_400_000

function toUtc(day: string): number {
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)))
}

function fromUtc(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
}

export function addDays(day: string, n: number): string {
  return fromUtc(toUtc(day) + n * DAY_MS)
}

/** Nombre de jours de `a` à `b` (positif si `b` est après `a`). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS)
}

/** Jour de la semaine, lundi = 0 … dimanche = 6. */
export function weekdayOf(day: string): number {
  return (new Date(toUtc(day)).getUTCDay() + 6) % 7
}

// ───────────────────────── Périodes ─────────────────────────

export type PeriodKind = '7d' | '30d' | '365d' | 'all' | 'custom'
export const PERIOD_KINDS: readonly PeriodKind[] = ['7d', '30d', '365d', 'all', 'custom']

export interface Period {
  kind: PeriodKind
  /** Bornes de la période personnalisée (incluses). */
  from?: string
  to?: string
}

export interface DayRange {
  from: string
  to: string
}

const PRESET_DAYS: Record<'7d' | '30d' | '365d', number> = { '7d': 7, '30d': 30, '365d': 365 }

/**
 * Bornes (incluses) d'une période. « Tout » commence au premier jour écrit ; une période
 * personnalisée invalide (dates manquantes, inversées, trop longue) retombe sur 30 jours.
 */
export function resolvePeriod(period: Period, today: string, firstDay: string | null): DayRange {
  if (period.kind === 'all') {
    const from = firstDay !== null && firstDay <= today ? firstDay : today
    return { from, to: today }
  }
  if (period.kind === 'custom') {
    const { from, to } = period
    if (isDay(from) && isDay(to) && from <= to && daysBetween(from, to) < STATS_LIMITS.customDays) {
      return { from, to }
    }
    return { from: addDays(today, -29), to: today }
  }
  return { from: addDays(today, -(PRESET_DAYS[period.kind] - 1)), to: today }
}

// ───────────────────────── Séries par jour ─────────────────────────

export function addedOf(entry: DailyEntry, metric: StatsMetric): number {
  return metric === 'words' ? entry.wordsAdded : entry.charsAdded
}

export function removedOf(entry: DailyEntry, metric: StatsMetric): number {
  return metric === 'words' ? entry.wordsRemoved : entry.charsRemoved
}

export interface DayPoint {
  day: string
  added: number
  removed: number
  /** Écrit net : ajouté − supprimé (négatif un jour de coupes). */
  net: number
}

/** Un point par jour de la période, zéros compris. */
export function fillDays(
  entries: readonly DailyEntry[],
  range: DayRange,
  metric: StatsMetric
): DayPoint[] {
  const byDay = new Map(entries.map((e) => [e.day, e]))
  const points: DayPoint[] = []
  const count = daysBetween(range.from, range.to)
  for (let i = 0; i <= count; i++) {
    const day = addDays(range.from, i)
    const entry = byDay.get(day)
    const added = entry ? addedOf(entry, metric) : 0
    const removed = entry ? removedOf(entry, metric) : 0
    points.push({ day, added, removed, net: added - removed })
  }
  return points
}

/** Somme courante de l'écrit net (la courbe cumulative). */
export function cumulative(points: readonly DayPoint[]): number[] {
  let sum = 0
  return points.map((p) => (sum += p.net))
}

export type Bucket = 'day' | 'week' | 'month'

/** Regroupement des barres : au jour jusqu'à 3 mois, à la semaine jusqu'à ~13 mois, puis au mois. */
export function chooseBucket(days: number): Bucket {
  if (days <= 92) return 'day'
  if (days <= 400) return 'week'
  return 'month'
}

export interface BucketPoint {
  /** Premier et dernier jour couverts (bornés à la période). */
  start: string
  end: string
  /** Nombre de jours de la période dans ce groupe (une semaine ou un mois de bord peut être partiel). */
  days: number
  added: number
  removed: number
  net: number
}

/** Regroupe les points par jour, semaine (lundi → dimanche) ou mois civil. */
export function bucketPoints(points: readonly DayPoint[], bucket: Bucket): BucketPoint[] {
  if (bucket === 'day') {
    return points.map((p) => ({
      start: p.day,
      end: p.day,
      days: 1,
      added: p.added,
      removed: p.removed,
      net: p.net
    }))
  }
  const groups = new Map<string, BucketPoint>()
  for (const p of points) {
    const key = bucket === 'week' ? addDays(p.day, -weekdayOf(p.day)) : p.day.slice(0, 7)
    const group = groups.get(key)
    if (group) {
      group.end = p.day
      group.days += 1
      group.added += p.added
      group.removed += p.removed
      group.net += p.net
    } else {
      groups.set(key, {
        start: p.day,
        end: p.day,
        days: 1,
        added: p.added,
        removed: p.removed,
        net: p.net
      })
    }
  }
  return [...groups.values()]
}

export interface Summary {
  days: number
  added: number
  removed: number
  net: number
  /** Jours où le net est positif. */
  activeDays: number
  averagePerDay: number
  /** Moyenne sur les seuls jours écrits ; 0 sans jour écrit. */
  averagePerActiveDay: number
  averagePerWeek: number
  averagePerMonth: number
  bestDay: { day: string; net: number } | null
}

const DAYS_PER_MONTH = 30.4375

export function summarize(points: readonly DayPoint[]): Summary {
  let added = 0
  let removed = 0
  let activeDays = 0
  let best: DayPoint | null = null
  for (const p of points) {
    added += p.added
    removed += p.removed
    if (p.net > 0) {
      activeDays++
      if (best === null || p.net > best.net) best = p
    }
  }
  const net = added - removed
  const days = points.length
  const perDay = days > 0 ? net / days : 0
  return {
    days,
    added,
    removed,
    net,
    activeDays,
    averagePerDay: perDay,
    averagePerActiveDay: activeDays > 0 ? net / activeDays : 0,
    averagePerWeek: perDay * 7,
    averagePerMonth: perDay * DAYS_PER_MONTH,
    bestDay: best ? { day: best.day, net: best.net } : null
  }
}

export interface Streaks {
  /** Jours consécutifs écrits jusqu'à aujourd'hui (ou hier : la journée n'est pas finie). */
  current: number
  best: number
  /** Dernier jour de la meilleure série (null sans série). */
  bestEnd: string | null
  /** Vrai si aujourd'hui compte déjà dans la série en cours. */
  todayDone: boolean
}

/** Séries de jours écrits (net > 0), sur tout l'historique. */
export function computeStreaks(
  entries: readonly DailyEntry[],
  today: string,
  metric: StatsMetric
): Streaks {
  const active = new Set<string>()
  for (const e of entries) if (addedOf(e, metric) - removedOf(e, metric) > 0) active.add(e.day)

  const days = [...active].sort()
  let best = 0
  let bestEnd: string | null = null
  let run = 0
  let previous: string | null = null
  for (const day of days) {
    run = previous !== null && daysBetween(previous, day) === 1 ? run + 1 : 1
    if (run > best) {
      best = run
      bestEnd = day
    }
    previous = day
  }

  const todayDone = active.has(today)
  let cursor = todayDone ? today : addDays(today, -1)
  let current = 0
  while (active.has(cursor)) {
    current++
    cursor = addDays(cursor, -1)
  }
  return { current, best, bestEnd, todayDone }
}

// ───────────────────────── Calendrier de chaleur ─────────────────────────

export interface HeatCell {
  day: string
  value: number
  /** 0 = rien d'écrit ; 1 à 4 = de moins en moins timide. */
  level: 0 | 1 | 2 | 3 | 4
  /** Faux pour les jours avant la période choisie (affichés estompés). */
  inPeriod: boolean
  future: boolean
}

export interface Heatmap {
  /** Semaines (lundi → dimanche), de la plus ancienne à la plus récente. */
  weeks: HeatCell[][]
  /** Seuils (nets) de passage aux niveaux 2, 3 et 4 ; pour la légende. */
  thresholds: [number, number, number]
}

const HEAT_MIN_WEEKS = 12
const HEAT_MAX_WEEKS = 53

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0
  const index = (sorted.length - 1) * q
  const low = Math.floor(index)
  const high = Math.ceil(index)
  const a = sorted[low] ?? 0
  const b = sorted[high] ?? a
  return a + (b - a) * (index - low)
}

/**
 * Calendrier de chaleur. Il couvre la période, élargie à 12 semaines au moins et bornée à
 * 53 ; les niveaux suivent les quartiles des jours écrits visibles (un grand jour ne rend pas
 * tous les autres pâles). Les jours hors période sont marqués pour être estompés.
 */
export function buildHeatmap(
  entries: readonly DailyEntry[],
  range: DayRange,
  metric: StatsMetric
): Heatmap {
  const maxStart = addDays(range.to, -(HEAT_MAX_WEEKS * 7 - 1))
  const minStart = addDays(range.to, -(HEAT_MIN_WEEKS * 7 - 1))
  let start = range.from < minStart ? range.from : minStart
  if (start < maxStart) start = maxStart
  start = addDays(start, -weekdayOf(start)) // recule jusqu'au lundi
  const end = addDays(range.to, 6 - weekdayOf(range.to)) // avance jusqu'au dimanche

  const byDay = new Map(entries.map((e) => [e.day, addedOf(e, metric) - removedOf(e, metric)]))
  const positives: number[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const v = byDay.get(d) ?? 0
    if (v > 0 && d <= range.to) positives.push(v)
  }
  positives.sort((a, b) => a - b)
  const t2 = quantile(positives, 0.25)
  const t3 = quantile(positives, 0.5)
  const t4 = quantile(positives, 0.75)

  const levelOf = (v: number): HeatCell['level'] => {
    if (v <= 0) return 0
    if (v > t4) return 4
    if (v > t3) return 3
    if (v > t2) return 2
    return 1
  }

  const weeks: HeatCell[][] = []
  const total = daysBetween(start, end) + 1
  for (let i = 0; i < total; i += 7) {
    const week: HeatCell[] = []
    for (let j = 0; j < 7; j++) {
      const day = addDays(start, i + j)
      const future = day > range.to
      const value = future ? 0 : (byDay.get(day) ?? 0)
      week.push({
        day,
        value,
        level: levelOf(value),
        inPeriod: day >= range.from && !future,
        future
      })
    }
    weeks.push(week)
  }
  return { weeks, thresholds: [t2, t3, t4] }
}

// ───────────────────────── Objectif et échéance ─────────────────────────

export type ProjectionState =
  /** Pas d'objectif de mots. */
  | 'no-goal'
  | 'reached'
  /** Aucun rythme récent : pas d'estimation possible. */
  | 'no-pace'
  /** Estimation sans date limite. */
  | 'estimate'
  | 'on-track'
  | 'late'
  /** La date limite est passée et l'objectif n'est pas atteint. */
  | 'overdue'

export interface Projection {
  state: ProjectionState
  goal: number | null
  total: number
  remaining: number
  /** Part accomplie, bornée entre 0 et 1. */
  ratio: number
  /** Rythme récent (mots par jour, moyenne sur 30 jours au plus). */
  pace: number
  /** Jour estimé d'achèvement au rythme récent (null sans rythme). */
  estimatedDay: string | null
  deadline: string | null
  /** Jours restants jusqu'à la date limite, aujourd'hui compris (négatif si dépassée). */
  daysLeft: number | null
  /** Rythme quotidien nécessaire pour finir à temps (null sans échéance ou si échue). */
  requiredPace: number | null
}

const PACE_WINDOW = 30
/** Au-delà, une « estimation » n'a plus de sens (≈ 27 ans). */
const MAX_ESTIMATE_DAYS = 10_000

/** Rythme récent : écrit net par jour sur les 30 derniers jours (moins si l'historique est plus court). */
export function recentPace(
  entries: readonly DailyEntry[],
  today: string,
  metric: StatsMetric = 'words'
): number {
  if (entries.length === 0) return 0
  const first = entries.reduce((min, e) => (e.day < min ? e.day : min), entries[0]!.day)
  const windowStart = addDays(today, -(PACE_WINDOW - 1))
  const from = first > windowStart ? first : windowStart
  if (from > today) return 0
  let net = 0
  for (const e of entries) {
    if (e.day >= from && e.day <= today) net += addedOf(e, metric) - removedOf(e, metric)
  }
  return Math.max(0, net / (daysBetween(from, today) + 1))
}

export function computeProjection(input: {
  total: number
  goal: number | null
  deadline: string | null
  today: string
  pace: number
}): Projection {
  const { total, goal, deadline, today, pace } = input
  const hasGoal = goal !== null && goal > 0
  const remaining = hasGoal ? Math.max(0, goal - total) : 0
  const daysLeft = deadline !== null ? daysBetween(today, deadline) + 1 : null
  const base = {
    goal: hasGoal ? goal : null,
    total,
    remaining,
    ratio: hasGoal ? Math.min(1, Math.max(0, total / goal)) : 0,
    pace,
    deadline,
    daysLeft,
    requiredPace:
      hasGoal && remaining > 0 && daysLeft !== null && daysLeft > 0 ? remaining / daysLeft : null
  }
  if (!hasGoal) return { ...base, state: 'no-goal', estimatedDay: null }
  if (remaining === 0) return { ...base, state: 'reached', estimatedDay: null }

  const daysNeeded = pace > 0 ? Math.ceil(remaining / pace) : null
  const estimatedDay =
    daysNeeded !== null && daysNeeded <= MAX_ESTIMATE_DAYS ? addDays(today, daysNeeded) : null

  if (deadline !== null && daysLeft !== null && daysLeft <= 0) {
    return { ...base, state: 'overdue', estimatedDay }
  }
  if (estimatedDay === null) return { ...base, state: 'no-pace', estimatedDay: null }
  if (deadline === null) return { ...base, state: 'estimate', estimatedDay }
  return { ...base, state: estimatedDay <= deadline ? 'on-track' : 'late', estimatedDay }
}

// ───────────────────────── Séances ─────────────────────────

/** Pause maximale entre deux enregistrements d'une même séance (au-delà : nouvelle séance). */
export const SESSION_GAP_SECONDS = 10 * 60
/** Temps crédité pour un intervalle entre deux enregistrements (les pauses plus longues sont bornées). */
export const SESSION_ACTIVE_CAP_SECONDS = 2 * 60
/** Temps crédité à l'ouverture d'une séance (la frappe qui précède le premier enregistrement). */
export const SESSION_FIRST_CREDIT_SECONDS = 30
/** Une séance plus courte que cela n'entre pas dans le calcul de vitesse (trop imprécise). */
export const SESSION_MIN_SPEED_SECONDS = 2 * 60

export interface SessionPlan {
  /** `extend` : la séance précédente continue ; `new` : on en ouvre une. */
  action: 'extend' | 'new'
  /** Secondes d'écriture à ajouter à la séance. */
  creditSeconds: number
}

/**
 * Décide si un enregistrement prolonge la dernière séance. Une nouvelle séance s'ouvre après une
 * pause de plus de 10 minutes ou à minuit (une séance reste rattachée à son jour de début, pour
 * que le total des séances d'un jour suive le journal quotidien).
 */
export function planSession(
  last: { endedAt: string; day: string } | null,
  now: Date,
  nowDay: string
): SessionPlan {
  if (last === null || last.day !== nowDay) {
    return { action: 'new', creditSeconds: SESSION_FIRST_CREDIT_SECONDS }
  }
  const gap = (now.getTime() - new Date(last.endedAt).getTime()) / 1000
  if (!Number.isFinite(gap) || gap > SESSION_GAP_SECONDS) {
    return { action: 'new', creditSeconds: SESSION_FIRST_CREDIT_SECONDS }
  }
  return {
    action: 'extend',
    creditSeconds: Math.round(Math.min(Math.max(gap, 0), SESSION_ACTIVE_CAP_SECONDS))
  }
}

export interface SessionRow {
  id: number
  day: string
  startedAt: string
  activeSeconds: number
  net: number
  /** Mots (ou signes) par heure ; null si la séance est trop courte. */
  perHour: number | null
}

export interface SessionSummary {
  count: number
  totalSeconds: number
  averageSeconds: number
  /** Vitesse moyenne pondérée par le temps, sur les séances assez longues ; null sans mesure. */
  perHour: number | null
  /** Séances de la période, la plus récente d'abord. */
  rows: SessionRow[]
}

export function summarizeSessions(
  sessions: readonly WritingSessionRecord[],
  range: DayRange,
  metric: StatsMetric
): SessionSummary {
  const inRange = sessions.filter((s) => s.day >= range.from && s.day <= range.to)
  const rows: SessionRow[] = inRange.map((s) => {
    const net = metric === 'words' ? s.wordsAdded - s.wordsRemoved : s.charsAdded - s.charsRemoved
    return {
      id: s.id,
      day: s.day,
      startedAt: s.startedAt,
      activeSeconds: s.activeSeconds,
      net,
      perHour: s.activeSeconds >= SESSION_MIN_SPEED_SECONDS ? (net * 3600) / s.activeSeconds : null
    }
  })
  rows.sort((a, b) =>
    a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : b.id - a.id
  )
  const totalSeconds = rows.reduce((n, r) => n + r.activeSeconds, 0)
  const measured = rows.filter((r) => r.perHour !== null)
  const measuredSeconds = measured.reduce((n, r) => n + r.activeSeconds, 0)
  const measuredNet = measured.reduce((n, r) => n + r.net, 0)
  return {
    count: rows.length,
    totalSeconds,
    averageSeconds: rows.length > 0 ? Math.round(totalSeconds / rows.length) : 0,
    perHour: measuredSeconds > 0 ? Math.max(0, (measuredNet * 3600) / measuredSeconds) : null,
    rows
  }
}

// ───────────────────────── Plan : chapitres, scènes, statuts ─────────────────────────

export interface PlanStatRow {
  id: number
  kind: NodeKind
  title: string
  depth: number
  /** Mots / signes de l'élément et de tout ce qu'il contient. */
  words: number
  chars: number
  /** Scènes contenues (1 pour une scène). */
  scenes: number
  goal: number | null
  statusId: number | null
}

export interface StatusShare {
  /** null = sans statut. */
  statusId: number | null
  name: string
  color: string
  words: number
  /** Éléments sans enfant (les « feuilles » du plan) portant ce statut. */
  leaves: number
}

export interface PlanStats {
  /** Plan dans l'ordre de lecture, corbeille exclue. */
  rows: PlanStatRow[]
  /** Répartition par statut des feuilles du plan, dans l'ordre des statuts, « sans statut » en dernier. */
  byStatus: StatusShare[]
  words: number
  chars: number
}

export function computePlanStats(
  nodes: readonly NodeSummary[],
  statuses: readonly ProjectStatus[],
  noStatusName: string
): PlanStats {
  const live = nodes.filter((n) => !n.trashed)
  const children = new Map<number | null, NodeSummary[]>()
  for (const n of live) {
    const list = children.get(n.parentId) ?? []
    list.push(n)
    children.set(n.parentId, list)
  }
  for (const list of children.values()) list.sort((a, b) => a.position - b.position || a.id - b.id)

  const rows: PlanStatRow[] = []
  const leaves: NodeSummary[] = []

  const visit = (node: NodeSummary, depth: number): PlanStatRow => {
    const row: PlanStatRow = {
      id: node.id,
      kind: node.kind,
      title: node.title,
      depth,
      words: node.wordCount,
      chars: node.charCount,
      scenes: node.kind === 'scene' ? 1 : 0,
      goal: node.wordGoal,
      statusId: node.statusId
    }
    rows.push(row) // réservé ici pour garder l'ordre de lecture ; complété après les enfants
    const kids = children.get(node.id) ?? []
    if (kids.length === 0) leaves.push(node)
    for (const kid of kids) {
      const sub = visit(kid, depth + 1)
      row.words += sub.words
      row.chars += sub.chars
      row.scenes += sub.scenes
    }
    return row
  }

  let words = 0
  let chars = 0
  for (const root of children.get(null) ?? []) {
    const row = visit(root, 0)
    words += row.words
    chars += row.chars
  }

  const shares = new Map<number | null, StatusShare>()
  for (const s of statuses) {
    shares.set(s.id, { statusId: s.id, name: s.name, color: s.color, words: 0, leaves: 0 })
  }
  shares.set(null, { statusId: null, name: noStatusName, color: '', words: 0, leaves: 0 })
  for (const leaf of leaves) {
    const share = shares.get(leaf.statusId) ?? shares.get(null)!
    share.words += leaf.wordCount
    share.leaves += 1
  }
  const ordered = [...statuses.map((s) => shares.get(s.id)!), shares.get(null)!]
  return { rows, byStatus: ordered.filter((s) => s.leaves > 0), words, chars }
}

// ───────────────────────── Durées et CSV ─────────────────────────

/** « 1 h 05 » / « 12 min » / « 40 s » : durée courte lisible. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  if (s < 60) return `${s} s`
  const minutes = Math.round(s / 60)
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${h} h ${String(m).padStart(2, '0')}`
}

export type CsvCell = string | number | null

/**
 * CSV adapté à Excel / LibreOffice en français : séparateur « ; », fin de ligne CRLF, valeurs
 * décimales avec un point (jamais de milliers). Les textes qui commencent par `= + - @` (ou
 * une tabulation) sont préfixés d'une apostrophe : un tableur ne les prendrait pas pour une formule.
 */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  const cell = (value: CsvCell): string => {
    if (value === null) return ''
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
    const safe = /^[=+\-@\t\r]/u.test(value) ? `'${value}` : value
    return /[;"\r\n]/u.test(safe) ? `"${safe.replace(/"/gu, '""')}"` : safe
  }
  return rows.map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n'
}

/** Arrondi à une décimale pour les moyennes exportées. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export function dailyCsv(points: readonly DayPoint[], headers: readonly string[]): string {
  const running = cumulative(points)
  return toCsv([
    headers,
    ...points.map((p, i) => [p.day, p.added, p.removed, p.net, running[i] ?? 0])
  ])
}

export function sessionsCsv(rows: readonly SessionRow[], headers: readonly string[]): string {
  return toCsv([
    headers,
    ...rows.map((r) => [
      r.day,
      r.startedAt,
      r.activeSeconds,
      r.net,
      r.perHour === null ? null : Math.round(r.perHour)
    ])
  ])
}

export function planCsv(rows: readonly PlanStatRow[], headers: readonly string[]): string {
  return toCsv([
    headers,
    ...rows.map((r) => [r.kind, r.depth, r.title, r.scenes, r.words, r.chars, r.goal])
  ])
}
