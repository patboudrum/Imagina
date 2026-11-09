/** Échelles des graphiques : graduations « rondes », conversions, positions. Pur et testé. */

/** Pas « rond » (1, 2, 2,5, 5 × 10ⁿ) donnant environ `count` intervalles sur `span`. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0) || count < 1) return 1
  const raw = span / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const factor =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10
  return factor * magnitude
}

export interface Axis {
  min: number
  max: number
  ticks: number[]
}

/** Axe vertical qui contient toujours 0 et [min, max], avec des graduations rondes. */
export function niceAxis(min: number, max: number, count = 4): Axis {
  const lo = Math.min(min, 0)
  const hi = Math.max(max, 0)
  if (lo === 0 && hi === 0) return { min: 0, max: 1, ticks: [0, 1] }
  const step = niceStep(hi - lo, count)
  const start = Math.floor(lo / step) * step
  const end = Math.ceil(hi / step) * step
  const ticks: number[] = []
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6)
  return { min: start, max: end, ticks }
}

/** Entier lisible : « 1 200 », « 12 k » sur un axe qui atteint 10 000 (un seul style par axe). */
export function formatTick(value: number, compact: boolean): string {
  if (!compact || value === 0) return new Intl.NumberFormat('fr-FR').format(value)
  const k = value / 1000
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(k)} k`
}

export function isCompactAxis(axis: Axis): boolean {
  return Math.max(Math.abs(axis.min), Math.abs(axis.max)) >= 10_000
}

/** Indices des graduations de l'axe horizontal : au plus `max`, régulièrement espacés. */
export function labelIndices(count: number, max: number): number[] {
  if (count <= 0) return []
  if (count <= max) return Array.from({ length: count }, (_, i) => i)
  const step = Math.ceil(count / max)
  const out: number[] = []
  for (let i = 0; i < count; i += step) out.push(i)
  return out
}

/**
 * Tracé d'une barre : coins arrondis (rayon `r`) du côté de la donnée, base droite. `top` est
 * l'ordonnée du bout de la barre, `base` celle de la ligne de base ; la barre peut descendre.
 */
export function barPath(x: number, w: number, base: number, top: number, r: number): string {
  const height = Math.abs(top - base)
  if (height < 0.5) return ''
  const radius = Math.max(0, Math.min(r, w / 2, height))
  const up = top < base
  if (up) {
    return `M${x},${base} V${top + radius} Q${x},${top} ${x + radius},${top} H${x + w - radius} Q${x + w},${top} ${x + w},${top + radius} V${base} Z`
  }
  return `M${x},${base} V${top - radius} Q${x},${top} ${x + radius},${top} H${x + w - radius} Q${x + w},${top} ${x + w},${top - radius} V${base} Z`
}

/** Indice du point le plus proche de `x` parmi `count` points régulièrement répartis sur [left, right]. */
export function nearestIndex(x: number, left: number, right: number, count: number): number {
  if (count <= 1 || right <= left) return 0
  const ratio = (x - left) / (right - left)
  return Math.min(count - 1, Math.max(0, Math.round(ratio * (count - 1))))
}

/** Indice de la bande (barre) contenant `x` quand `count` bandes égales couvrent [left, right]. */
export function bandIndex(x: number, left: number, right: number, count: number): number {
  if (count <= 1 || right <= left) return 0
  const ratio = (x - left) / (right - left)
  return Math.min(count - 1, Math.max(0, Math.floor(ratio * count)))
}
