import { describe, expect, it } from 'vitest'
import type { NodeSummary, ProjectStatus } from '@shared/project'
import { isDay, type DailyEntry, type WritingSessionRecord } from '@shared/stats'
import {
  addDays,
  bucketPoints,
  chooseBucket,
  buildHeatmap,
  computePlanStats,
  computeProjection,
  computeStreaks,
  cumulative,
  daysBetween,
  fillDays,
  formatDuration,
  planSession,
  recentPace,
  resolvePeriod,
  summarize,
  summarizeSessions,
  toCsv,
  weekdayOf
} from '@shared/stats-engine'

function entry(day: string, added: number, removed = 0): DailyEntry {
  return {
    day,
    wordsAdded: added,
    wordsRemoved: removed,
    charsAdded: added * 6,
    charsRemoved: removed * 6
  }
}

describe('calendrier', () => {
  it('additionne des jours à travers les mois, les années et le changement d’heure', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02')
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2) // changement d'heure
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
  })

  it('donne le jour de la semaine, lundi = 0', () => {
    expect(weekdayOf('2026-11-09')).toBe(0) // lundi
    expect(weekdayOf('2026-11-15')).toBe(6)
  })

  it('valide un vrai jour du calendrier', () => {
    expect(isDay('2026-02-28')).toBe(true)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('2026-2-3')).toBe(false)
    expect(isDay(20260101)).toBe(false)
  })
})

describe('périodes', () => {
  const today = '2026-11-09'

  it('résout les périodes prédéfinies, bornes incluses', () => {
    expect(resolvePeriod({ kind: '7d' }, today, null)).toEqual({ from: '2026-11-03', to: today })
    expect(resolvePeriod({ kind: '30d' }, today, null)).toEqual({ from: '2026-10-11', to: today })
    expect(resolvePeriod({ kind: '365d' }, today, null).from).toBe('2025-11-10')
  })

  it('« tout » commence au premier jour écrit', () => {
    expect(resolvePeriod({ kind: 'all' }, today, '2026-09-01').from).toBe('2026-09-01')
    expect(resolvePeriod({ kind: 'all' }, today, null)).toEqual({ from: today, to: today })
  })

  it('accepte une période personnalisée valide et retombe sur 30 jours sinon', () => {
    expect(
      resolvePeriod({ kind: 'custom', from: '2026-01-01', to: '2026-01-31' }, today, null)
    ).toEqual({ from: '2026-01-01', to: '2026-01-31' })
    const fallback = { from: '2026-10-11', to: today }
    expect(
      resolvePeriod({ kind: 'custom', from: '2026-02-01', to: '2026-01-01' }, today, null)
    ).toEqual(fallback)
    expect(resolvePeriod({ kind: 'custom' }, today, null)).toEqual(fallback)
    expect(
      resolvePeriod({ kind: 'custom', from: '1999-01-01', to: '2026-01-01' }, today, null)
    ).toEqual(fallback)
  })
})

describe('séries par jour', () => {
  const range = { from: '2026-11-01', to: '2026-11-05' }
  const entries = [
    entry('2026-11-01', 500),
    entry('2026-11-03', 300, 400),
    entry('2026-11-04', 1000, 100)
  ]

  it('remplit les jours sans écriture et calcule le net', () => {
    const points = fillDays(entries, range, 'words')
    expect(points.map((p) => p.net)).toEqual([500, 0, -100, 900, 0])
    expect(points[2]).toMatchObject({ added: 300, removed: 400 })
    expect(fillDays(entries, range, 'chars')[0]?.net).toBe(3000)
  })

  it('cumule le net, y compris un jour de coupes', () => {
    expect(cumulative(fillDays(entries, range, 'words'))).toEqual([500, 500, 400, 1300, 1300])
  })

  it('résume : totaux, jours écrits, moyennes, meilleur jour', () => {
    const s = summarize(fillDays(entries, range, 'words'))
    expect(s).toMatchObject({ days: 5, added: 1800, removed: 500, net: 1300, activeDays: 2 })
    expect(s.averagePerDay).toBe(260)
    expect(s.averagePerActiveDay).toBe(650)
    expect(s.averagePerWeek).toBe(1820)
    expect(s.bestDay).toEqual({ day: '2026-11-04', net: 900 })
  })

  it('n’a pas de meilleur jour quand rien n’est écrit', () => {
    const s = summarize(fillDays([], range, 'words'))
    expect(s.bestDay).toBeNull()
    expect(s.averagePerActiveDay).toBe(0)
  })
})

describe('séries de jours consécutifs', () => {
  const log = [
    entry('2026-11-01', 100),
    entry('2026-11-02', 100),
    entry('2026-11-03', 100),
    entry('2026-11-05', 100),
    entry('2026-11-06', 100)
  ]

  it('compte la série en cours jusqu’à aujourd’hui', () => {
    expect(computeStreaks(log, '2026-11-06', 'words')).toMatchObject({
      current: 2,
      best: 3,
      bestEnd: '2026-11-03',
      todayDone: true
    })
  })

  it('ne casse pas la série tant que la journée n’est pas finie', () => {
    expect(computeStreaks(log, '2026-11-07', 'words')).toMatchObject({
      current: 2,
      todayDone: false
    })
  })

  it('la casse après un jour entier sans écrire', () => {
    expect(computeStreaks(log, '2026-11-08', 'words').current).toBe(0)
  })

  it('ne compte pas un jour de seules coupes', () => {
    const cuts = [entry('2026-11-05', 100), entry('2026-11-06', 50, 200)]
    expect(computeStreaks(cuts, '2026-11-06', 'words')).toMatchObject({ current: 1, best: 1 })
  })

  it('est vide sans historique', () => {
    expect(computeStreaks([], '2026-11-06', 'words')).toEqual({
      current: 0,
      best: 0,
      bestEnd: null,
      todayDone: false
    })
  })
})

describe('calendrier de chaleur', () => {
  it('forme des semaines pleines, du lundi au dimanche, et marque le futur', () => {
    const today = '2026-11-11' // mercredi
    const map = buildHeatmap([entry('2026-11-10', 400)], { from: '2026-11-05', to: today }, 'words')
    for (const week of map.weeks) {
      expect(week).toHaveLength(7)
      expect(weekdayOf(week[0]!.day)).toBe(0)
    }
    expect(map.weeks.length).toBeGreaterThanOrEqual(12)
    const flat = map.weeks.flat()
    expect(flat.find((c) => c.day === '2026-11-12')?.future).toBe(true)
    expect(flat.find((c) => c.day === '2026-11-10')).toMatchObject({
      level: 1,
      inPeriod: true,
      value: 400
    })
    // Avant la période : visible mais marqué hors période.
    expect(flat.find((c) => c.day === '2026-11-02')?.inPeriod).toBe(false)
  })

  it('répartit les niveaux selon les quartiles des jours écrits', () => {
    const entries = [100, 200, 300, 400, 500, 600, 700, 800].map((n, i) =>
      entry(addDays('2026-10-01', i), n)
    )
    const map = buildHeatmap(entries, { from: '2026-10-01', to: '2026-10-31' }, 'words')
    const level = (day: string): number => map.weeks.flat().find((c) => c.day === day)!.level
    expect(level('2026-10-01')).toBe(1)
    expect(level('2026-10-08')).toBe(4)
    expect(level('2026-10-20')).toBe(0)
    expect(map.thresholds[0]).toBeLessThan(map.thresholds[2])
  })

  it('borne le calendrier à 53 semaines', () => {
    const map = buildHeatmap([], { from: '2015-01-01', to: '2026-11-11' }, 'words')
    expect(map.weeks.length).toBeLessThanOrEqual(54)
  })

  it('un jour de coupes n’est pas coloré', () => {
    const map = buildHeatmap(
      [entry('2026-11-10', 10, 300)],
      { from: '2026-11-01', to: '2026-11-11' },
      'words'
    )
    expect(map.weeks.flat().find((c) => c.day === '2026-11-10')?.level).toBe(0)
  })
})

describe('rythme et estimation de fin', () => {
  const today = '2026-11-30'

  it('calcule le rythme sur les 30 derniers jours, zéros compris', () => {
    const log = [entry('2026-11-01', 3000), entry('2026-11-30', 3000)]
    expect(recentPace(log, today)).toBe(200)
  })

  it('ne dilue pas le rythme d’un projet commencé récemment', () => {
    expect(recentPace([entry('2026-11-28', 300)], today)).toBe(100) // 3 jours : 28, 29, 30
    expect(recentPace([], today)).toBe(0)
  })

  it('ignore l’écrit d’avant la fenêtre', () => {
    expect(recentPace([entry('2026-01-01', 90_000), entry('2026-11-30', 30)], today)).toBe(1)
  })

  it('sans objectif', () => {
    expect(
      computeProjection({ total: 500, goal: null, deadline: null, today, pace: 100 }).state
    ).toBe('no-goal')
  })

  it('objectif atteint', () => {
    const p = computeProjection({ total: 80_000, goal: 80_000, deadline: null, today, pace: 0 })
    expect(p).toMatchObject({ state: 'reached', remaining: 0, ratio: 1 })
  })

  it('estime la date de fin au rythme récent', () => {
    const p = computeProjection({ total: 70_000, goal: 80_000, deadline: null, today, pace: 500 })
    expect(p).toMatchObject({ state: 'estimate', remaining: 10_000, estimatedDay: '2026-12-20' })
  })

  it('dans les temps / en retard selon la date limite', () => {
    const base = { total: 70_000, goal: 80_000, today, pace: 500 }
    const ok = computeProjection({ ...base, deadline: '2026-12-31' })
    expect(ok.state).toBe('on-track')
    expect(ok.daysLeft).toBe(32)
    expect(ok.requiredPace).toBeCloseTo(10_000 / 32)
    expect(computeProjection({ ...base, deadline: '2026-12-10' }).state).toBe('late')
  })

  it('date limite dépassée, ou rythme nul', () => {
    expect(
      computeProjection({ total: 10, goal: 100, deadline: '2026-11-01', today, pace: 5 }).state
    ).toBe('overdue')
    const none = computeProjection({ total: 10, goal: 100, deadline: null, today, pace: 0 })
    expect(none).toMatchObject({ state: 'no-pace', estimatedDay: null })
  })

  it('refuse une estimation absurde (rythme minuscule)', () => {
    expect(
      computeProjection({ total: 0, goal: 1_000_000, deadline: null, today, pace: 0.01 }).state
    ).toBe('no-pace')
  })

  it('le dernier jour de l’échéance compte encore', () => {
    const p = computeProjection({ total: 0, goal: 100, deadline: today, today, pace: 0 })
    expect(p.daysLeft).toBe(1)
    expect(p.requiredPace).toBe(100)
  })
})

describe('séances', () => {
  const at = (iso: string): Date => new Date(iso)

  it('ouvre une séance sans séance précédente', () => {
    expect(planSession(null, at('2026-11-09T10:00:00'), '2026-11-09')).toEqual({
      action: 'new',
      creditSeconds: 30
    })
  })

  it('prolonge après une courte pause et crédite l’intervalle', () => {
    const last = { endedAt: at('2026-11-09T10:00:00').toISOString(), day: '2026-11-09' }
    expect(planSession(last, at('2026-11-09T10:00:20'), '2026-11-09')).toEqual({
      action: 'extend',
      creditSeconds: 20
    })
  })

  it('borne le crédit d’un long intervalle à deux minutes', () => {
    const last = { endedAt: at('2026-11-09T10:00:00').toISOString(), day: '2026-11-09' }
    expect(planSession(last, at('2026-11-09T10:08:00'), '2026-11-09')).toEqual({
      action: 'extend',
      creditSeconds: 120
    })
  })

  it('ouvre une nouvelle séance après plus de dix minutes ou à minuit', () => {
    const last = { endedAt: at('2026-11-09T10:00:00').toISOString(), day: '2026-11-09' }
    expect(planSession(last, at('2026-11-09T10:10:01'), '2026-11-09').action).toBe('new')
    const late = { endedAt: at('2026-11-09T23:58:00').toISOString(), day: '2026-11-09' }
    expect(planSession(late, at('2026-11-10T00:01:00'), '2026-11-10').action).toBe('new')
  })

  it('tolère une horloge qui recule', () => {
    const last = { endedAt: at('2026-11-09T10:00:00').toISOString(), day: '2026-11-09' }
    expect(planSession(last, at('2026-11-09T09:59:00'), '2026-11-09')).toEqual({
      action: 'extend',
      creditSeconds: 0
    })
  })

  function session(
    id: number,
    day: string,
    seconds: number,
    added: number,
    removed = 0
  ): WritingSessionRecord {
    return {
      id,
      day,
      startedAt: `${day}T09:00:00.000Z`,
      endedAt: `${day}T10:00:00.000Z`,
      activeSeconds: seconds,
      wordsAdded: added,
      wordsRemoved: removed,
      charsAdded: added * 6,
      charsRemoved: removed * 6
    }
  }

  it('calcule la vitesse pondérée par le temps, sans les séances trop courtes', () => {
    const sessions = [
      session(1, '2026-11-05', 3600, 600),
      session(2, '2026-11-06', 1800, 600),
      session(3, '2026-11-07', 60, 500), // trop courte : exclue de la vitesse
      session(4, '2026-10-01', 3600, 9999) // hors période
    ]
    const s = summarizeSessions(sessions, { from: '2026-11-01', to: '2026-11-09' }, 'words')
    expect(s.count).toBe(3)
    expect(s.totalSeconds).toBe(5460)
    expect(s.perHour).toBe(800) // 1200 mots en 1,5 h
    expect(s.rows[0]?.day).toBe('2026-11-07')
    expect(s.rows[0]?.perHour).toBeNull()
    expect(s.rows.find((r) => r.id === 2)?.perHour).toBe(1200)
  })

  it('n’a pas de vitesse sans séance mesurable', () => {
    const s = summarizeSessions(
      [session(1, '2026-11-07', 30, 50)],
      { from: '2026-11-01', to: '2026-11-09' },
      'words'
    )
    expect(s.perHour).toBeNull()
    expect(
      summarizeSessions([], { from: '2026-11-01', to: '2026-11-09' }, 'words').averageSeconds
    ).toBe(0)
  })

  it('formate les durées', () => {
    expect(formatDuration(40)).toBe('40 s')
    expect(formatDuration(12 * 60)).toBe('12 min')
    expect(formatDuration(3900)).toBe('1 h 05')
    expect(formatDuration(-5)).toBe('0 s')
  })
})

describe('statistiques du plan', () => {
  function node(
    id: number,
    parentId: number | null,
    kind: NodeSummary['kind'],
    words: number,
    extra: Partial<NodeSummary> = {}
  ): NodeSummary {
    return {
      id,
      parentId,
      kind,
      position: id,
      title: `N${id}`,
      statusId: null,
      wordCount: words,
      charCount: words * 6,
      wordGoal: null,
      synopsis: '',
      pov: '',
      location: '',
      storyDate: '',
      tagIds: [],
      trashed: false,
      updatedAt: '',
      ...extra
    }
  }
  const statuses: ProjectStatus[] = [
    { id: 1, name: 'Premier jet', color: '#d19a3f', position: 0 },
    { id: 2, name: 'Révisé', color: '#7a9e6b', position: 1 }
  ]

  it('agrège par chapitre, ignore la corbeille et répartit par statut', () => {
    const nodes = [
      node(1, null, 'chapter', 0),
      node(2, 1, 'scene', 1000, { statusId: 1 }),
      node(3, 1, 'scene', 500, { statusId: 2 }),
      node(4, null, 'chapter', 0),
      node(5, 4, 'scene', 700),
      node(6, 4, 'scene', 9999, { trashed: true }),
      node(7, 1, 'scene', 100, { statusId: 1 })
    ]
    const stats = computePlanStats(nodes, statuses, 'Sans statut')
    expect(stats.words).toBe(2300)
    expect(stats.rows.map((r) => [r.id, r.depth, r.words, r.scenes])).toEqual([
      [1, 0, 1600, 3],
      [2, 1, 1000, 1],
      [3, 1, 500, 1],
      [7, 1, 100, 1],
      [4, 0, 700, 1],
      [5, 1, 700, 1]
    ])
    expect(stats.byStatus.map((s) => [s.name, s.words, s.leaves])).toEqual([
      ['Premier jet', 1100, 2],
      ['Révisé', 500, 1],
      ['Sans statut', 700, 1]
    ])
  })

  it('est vide sans élément', () => {
    expect(computePlanStats([], statuses, 'Sans statut')).toEqual({
      rows: [],
      byStatus: [],
      words: 0,
      chars: 0
    })
  })
})

describe('export CSV', () => {
  it('sépare par « ; », termine par CRLF et protège les champs', () => {
    expect(
      toCsv([
        ['a', 1, null],
        ['b;c', 'dit "oui"', 2.5]
      ])
    ).toBe('a;1;\r\n"b;c";"dit ""oui""";2.5\r\n')
  })

  it('neutralise une formule de tableur dans un texte, pas dans un nombre', () => {
    expect(toCsv([['=SOMME(A1)', '-1', '@x', -4]])).toBe("'=SOMME(A1);'-1;'@x;-4\r\n")
  })

  it('écarte les nombres non finis', () => {
    expect(toCsv([[Number.NaN, Infinity]])).toBe(';\r\n')
  })
})

describe('regroupement des barres', () => {
  it('choisit le grain selon la durée', () => {
    expect(chooseBucket(7)).toBe('day')
    expect(chooseBucket(92)).toBe('day')
    expect(chooseBucket(93)).toBe('week')
    expect(chooseBucket(365)).toBe('week')
    expect(chooseBucket(401)).toBe('month')
  })

  it('regroupe par semaine du lundi au dimanche, avec des bords partiels', () => {
    // mercredi 4 novembre → mardi 10 novembre 2026
    const points = fillDays(
      [entry('2026-11-04', 100), entry('2026-11-08', 50, 10), entry('2026-11-09', 70)],
      { from: '2026-11-04', to: '2026-11-10' },
      'words'
    )
    const weeks = bucketPoints(points, 'week')
    expect(weeks).toHaveLength(2)
    expect(weeks[0]).toMatchObject({ start: '2026-11-04', end: '2026-11-08', days: 5, net: 140 })
    expect(weeks[1]).toMatchObject({ start: '2026-11-09', end: '2026-11-10', days: 2, net: 70 })
  })

  it('regroupe par mois civil et ne change rien au grain « jour »', () => {
    const points = fillDays(
      [entry('2026-01-31', 10), entry('2026-02-01', 20, 5)],
      { from: '2026-01-30', to: '2026-02-02' },
      'words'
    )
    expect(bucketPoints(points, 'month').map((b) => [b.start, b.days, b.net])).toEqual([
      ['2026-01-30', 2, 10],
      ['2026-02-01', 2, 15]
    ])
    expect(bucketPoints(points, 'day')).toHaveLength(4)
  })
})
