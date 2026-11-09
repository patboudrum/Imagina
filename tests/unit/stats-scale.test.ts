import { describe, expect, it } from 'vitest'
import {
  bandIndex,
  barPath,
  formatTick,
  isCompactAxis,
  labelIndices,
  nearestIndex,
  niceAxis,
  niceStep
} from '@renderer/features/stats/scale'

describe('échelles des graphiques', () => {
  it('choisit un pas rond', () => {
    expect(niceStep(1000, 4)).toBe(250)
    expect(niceStep(97, 4)).toBe(25)
    expect(niceStep(0, 4)).toBe(1)
    expect(niceStep(8, 4)).toBe(2)
  })

  it('construit un axe qui contient toujours 0 et les données', () => {
    const axis = niceAxis(0, 920)
    expect(axis.min).toBe(0)
    expect(axis.max).toBeGreaterThanOrEqual(920)
    expect(axis.ticks[0]).toBe(0)
    expect(axis.ticks.at(-1)).toBe(axis.max)
  })

  it('descend sous zéro pour un jour de coupes', () => {
    const axis = niceAxis(-300, 800)
    expect(axis.min).toBeLessThanOrEqual(-300)
    expect(axis.ticks).toContain(0)
  })

  it('gère des données toutes nulles', () => {
    expect(niceAxis(0, 0)).toEqual({ min: 0, max: 1, ticks: [0, 1] })
  })

  it('n’accumule pas d’erreur d’arrondi dans les graduations', () => {
    expect(niceAxis(0, 0.7, 7).ticks.every((t) => Number.isFinite(t))).toBe(true)
    expect(niceAxis(0, 7, 4).ticks).toEqual([0, 2, 4, 6, 8])
  })

  it('formate les graduations : complet sous 10 000, compact au-delà', () => {
    expect(isCompactAxis(niceAxis(0, 7000))).toBe(false)
    expect(isCompactAxis(niceAxis(0, 40_000))).toBe(true)
    expect(formatTick(2500, false)).toMatch(/^2\s?500$/u)
    expect(formatTick(12_500, true)).toMatch(/^12,5\sk$/u)
  })

  it('répartit les étiquettes', () => {
    expect(labelIndices(5, 8)).toEqual([0, 1, 2, 3, 4])
    expect(labelIndices(30, 6)).toEqual([0, 5, 10, 15, 20, 25])
    expect(labelIndices(0, 6)).toEqual([])
  })

  it('arrondit le bout de la barre et laisse la base droite', () => {
    expect(barPath(0, 10, 100, 40, 4)).toBe('M0,100 V44 Q0,40 4,40 H6 Q10,40 10,44 V100 Z')
    expect(barPath(0, 10, 100, 160, 4)).toBe('M0,100 V156 Q0,160 4,160 H6 Q10,160 10,156 V100 Z')
    expect(barPath(0, 10, 100, 100, 4)).toBe('')
    // Une barre très basse réduit son rayon plutôt que de se déformer.
    expect(barPath(0, 10, 100, 98, 4)).toContain('V100')
  })

  it('retrouve le point ou la bande sous le pointeur', () => {
    expect(nearestIndex(0, 0, 100, 11)).toBe(0)
    expect(nearestIndex(54, 0, 100, 11)).toBe(5)
    expect(nearestIndex(500, 0, 100, 11)).toBe(10)
    expect(nearestIndex(10, 0, 100, 1)).toBe(0)
    expect(bandIndex(0, 0, 100, 10)).toBe(0)
    expect(bandIndex(99, 0, 100, 10)).toBe(9)
    expect(bandIndex(-5, 0, 100, 10)).toBe(0)
  })
})
