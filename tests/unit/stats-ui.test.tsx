import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { DailyEntry, StatsOverview, TextStats, WritingSessionRecord } from '@shared/stats'
import { StatsFilters } from '@renderer/features/stats/StatsFilters'
import { StatsNav } from '@renderer/features/stats/StatsNav'
import { StatsStage } from '@renderer/features/stats/StatsStage'
import { readableOn } from '@renderer/features/stats/color'
import { useProjectStore } from '@renderer/store/project-store'
import { useStatsStore } from '@renderer/store/stats-store'
import { makeNode } from './fixtures'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

function entry(day: string, added: number, removed = 0): DailyEntry {
  return {
    day,
    wordsAdded: added,
    wordsRemoved: removed,
    charsAdded: added * 6,
    charsRemoved: removed * 6
  }
}

function session(id: number, day: string, seconds: number, added: number): WritingSessionRecord {
  return {
    id,
    day,
    startedAt: `${day}T09:00:00`,
    endedAt: `${day}T10:00:00`,
    activeSeconds: seconds,
    wordsAdded: added,
    wordsRemoved: 0,
    charsAdded: added * 6,
    charsRemoved: 0
  }
}

const TODAY = '2026-11-09'

function overview(extra: Partial<StatsOverview> = {}): StatsOverview {
  return {
    today: TODAY,
    days: [
      entry('2026-11-05', 400),
      entry('2026-11-06', 900, 100),
      entry('2026-11-07', 200),
      entry('2026-11-08', 600),
      entry('2026-11-09', 450)
    ],
    sessions: [session(1, '2026-11-08', 3600, 600), session(2, '2026-11-09', 1800, 450)],
    deadline: null,
    wordGoal: 80000,
    dailyGoal: 500,
    projectWords: 40000,
    ...extra
  }
}

const TEXT: TextStats = {
  scenes: 3,
  truncated: false,
  words: 41200,
  chars: 233100,
  charsNoSpaces: 190400,
  paragraphs: 960,
  sentences: 2810,
  averageSentenceWords: 14.7,
  longestSentenceWords: 71,
  vocabularyRatio: 0.19,
  readingMinutes: 179,
  frequentWords: [
    { word: 'chevalier', count: 214 },
    { word: 'forêt', count: 160 }
  ],
  echoes: [{ word: 'silence', pairs: 9, count: 31 }],
  phrases: [{ phrase: 'au bout du', count: 7 }]
}

let api: Record<string, Mock>

function install(data: StatsOverview = overview()): void {
  api = {
    overview: vi.fn(async () => ok(data)),
    text: vi.fn(async () => ok(TEXT)),
    setDeadline: vi.fn(async (day: string | null) => ok(day)),
    exportCsv: vi.fn(async () => ok('/tmp/x.csv'))
  }
  window.imagina = { stats: api } as unknown as typeof window.imagina
}

beforeEach(() => {
  install()
  useStatsStore.getState().reset()
  useStatsStore.setState({
    view: 'writing',
    metric: 'words',
    period: { kind: '30d' },
    showRepeats: false
  })
  useProjectStore.setState({
    project: {
      path: '/p',
      meta: { wordGoal: 80000 },
      recovery: { kind: 'none' }
    } as never,
    projectWordCount: 40000,
    dailyGoal: 500,
    statuses: [
      { id: 1, name: 'Premier jet', color: '#d19a3f', position: 0 },
      { id: 2, name: 'Révisé', color: '#7a9e6b', position: 1 }
    ],
    nodes: [
      makeNode(1, 'chapter', null, 0, { title: 'Chapitre 1', wordGoal: 8000 }),
      makeNode(2, 'scene', 1, 0, {
        title: 'Scène A',
        wordCount: 3000,
        charCount: 18000,
        statusId: 1
      }),
      makeNode(3, 'scene', 1, 1, {
        title: 'Scène B',
        wordCount: 1000,
        charCount: 6000,
        statusId: 2
      }),
      makeNode(4, 'scene', null, 1, { title: 'Scène C', wordCount: 500, charCount: 3000 })
    ]
  })
})

afterEach(() => {
  useStatsStore.getState().reset()
})

describe('statistiques : vue Écriture', () => {
  it('charge les données à l’entrée et affiche objectif, chiffres clés et graphiques', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    expect(api['overview']).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('goal-percent')).toHaveTextContent('50')
    expect(screen.getByTestId('kpi-today')).toHaveTextContent('450')
    expect(screen.getByTestId('kpi-today')).toHaveTextContent('sur 500')
    expect(screen.getByTestId('kpi-streak')).toHaveTextContent('5 jours')
    expect(screen.getByTestId('kpi-best')).toHaveTextContent('800')
    for (const id of ['bars-chart', 'cumulative-chart', 'heatmap-chart']) {
      expect(screen.getByTestId(id)).toBeInTheDocument()
    }
    expect(screen.getByTestId('kpi-speed')).toHaveTextContent('700')
  })

  it('estime la fin et signale un retard par rapport à la date limite', async () => {
    install(overview({ deadline: '2026-11-30' }))
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    const status = screen.getByTestId('goal-status')
    expect(status).toHaveAttribute('data-state', 'late')
    expect(status).toHaveTextContent('En retard')
    expect(status).toHaveTextContent('nécessaires')
  })

  it('enregistre la date limite saisie, et la retire', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.change(screen.getByLabelText('Date limite'), { target: { value: '2027-01-15' } })
    await waitFor(() => expect(api['setDeadline']).toHaveBeenCalledWith('2027-01-15'))
    await waitFor(() => expect(screen.getByLabelText('Date limite')).toHaveValue('2027-01-15'))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la date limite' }))
    await waitFor(() => expect(api['setDeadline']).toHaveBeenLastCalledWith(null))
  })

  it('invite à fixer un objectif quand il n’y en a pas', async () => {
    useProjectStore.setState({ project: { path: '/p', meta: { wordGoal: null } } as never })
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    expect(screen.getByTestId('stats-goal')).toHaveTextContent('Fixez un objectif')
    expect(screen.queryByTestId('goal-percent')).toBeNull()
  })

  it('montre un accueil quand rien n’a encore été écrit', async () => {
    install(overview({ days: [], sessions: [] }))
    render(<StatsStage />)
    expect(await screen.findByTestId('stats-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('bars-chart')).toBeNull()
  })

  it('chaque graphique a son tableau', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.click(screen.getByTestId('card-bars-table'))
    const table = within(screen.getByTestId('card-bars')).getByTestId('buckets-table')
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(5)
    expect(table).toHaveTextContent('900')
    fireEvent.click(screen.getByTestId('card-cumulative-table'))
    expect(
      within(screen.getByTestId('card-cumulative')).getByTestId('daily-table')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('card-sessions-table'))
    expect(screen.getByTestId('sessions-table')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('card-bars-graph'))
    expect(screen.getByTestId('bars-chart')).toBeInTheDocument()
  })

  it('navigue au clavier dans les barres et affiche l’info-bulle', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    const svg = within(screen.getByTestId('bars-chart')).getByRole('img')
    svg.focus()
    fireEvent.keyDown(svg, { key: 'ArrowLeft' })
    expect(screen.getByTestId('chart-tooltip')).toBeInTheDocument()
    fireEvent.keyDown(svg, { key: 'Escape' })
    expect(screen.queryByTestId('chart-tooltip')).toBeNull()
  })

  it('change d’unité sans recharger', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.click(screen.getByTestId('metric-chars'))
    expect(screen.getByTestId('kpi-today')).toHaveTextContent('2 700')
    expect(api['overview']).toHaveBeenCalledTimes(1)
  })

  it('une période personnalisée invalide prévient et retombe sur 30 jours', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.click(screen.getByTestId('period-custom'))
    fireEvent.change(screen.getByTestId('period-from'), { target: { value: '2026-12-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Période invalide')
    expect(screen.getByTestId('bars-chart')).toBeInTheDocument()
  })

  it('affiche l’erreur d’un chargement en échec', async () => {
    api['overview']!.mockResolvedValueOnce({ ok: false, error: { code: 'io-error' } })
    render(<StatsStage />)
    expect(await screen.findByTestId('stats-error')).toBeInTheDocument()
  })
})

describe('statistiques : export CSV', () => {
  it('exporte le journal quotidien avec la période et l’unité affichées', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.click(screen.getByTestId('export-menu'))
    fireEvent.click(screen.getByTestId('export-daily'))
    await waitFor(() => expect(api['exportCsv']).toHaveBeenCalledTimes(1))
    const input = api['exportCsv']!.mock.calls[0]![0] as { fileName: string; content: string }
    expect(input.fileName).toBe('journal-quotidien-mots-2026-10-11_2026-11-09.csv')
    const lines = input.content.trim().split('\r\n')
    expect(lines[0]).toBe('Jour;Ajoutés;Supprimés;Net;Cumul')
    expect(lines).toHaveLength(31)
    expect(lines).toContain('2026-11-06;900;100;800;1200')
    expect(await screen.findByText('Fichier enregistré.')).toBeInTheDocument()
  })

  it('exporte les séances', async () => {
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.click(screen.getByTestId('export-menu'))
    fireEvent.click(screen.getByTestId('export-sessions'))
    await waitFor(() => expect(api['exportCsv']).toHaveBeenCalled())
    const { content } = api['exportCsv']!.mock.calls[0]![0] as { content: string }
    expect(content).toContain('2026-11-08;2026-11-08T09:00:00;3600;600;600')
  })

  it('ne fait rien quand l’utilisateur annule la boîte de dialogue', async () => {
    api['exportCsv']!.mockResolvedValueOnce(ok(null))
    render(<StatsStage />)
    await screen.findByTestId('stats-writing')
    fireEvent.click(screen.getByTestId('export-menu'))
    fireEvent.click(screen.getByTestId('export-daily'))
    await waitFor(() => expect(api['exportCsv']).toHaveBeenCalled())
    expect(screen.queryByText('Fichier enregistré.')).toBeNull()
  })

  it('le menu se ferme avec Échap', async () => {
    render(<StatsFilters />)
    fireEvent.click(screen.getByTestId('export-menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('statistiques : vue Plan', () => {
  it('répartit les mots par statut et agrège par chapitre', async () => {
    useStatsStore.setState({ view: 'plan' })
    render(<StatsStage />)
    const chart = await screen.findByTestId('status-chart')
    expect(chart).toHaveTextContent('Premier jet')
    expect(chart).toHaveTextContent('Sans statut')
    const table = screen.getByTestId('plan-table')
    const chapter = within(table).getByText('Chapitre 1').closest('tr')!
    expect(chapter).toHaveTextContent('4 000')
    expect(chapter).toHaveTextContent('4 000 / 8 000')
    fireEvent.click(screen.getByTestId('card-status-table'))
    expect(screen.getByTestId('status-table')).toHaveTextContent('3 000')
  })

  it('affiche un message pour un plan vide', async () => {
    useProjectStore.setState({ nodes: [] })
    useStatsStore.setState({ view: 'plan' })
    render(<StatsStage />)
    expect(await screen.findByTestId('plan-empty')).toBeInTheDocument()
  })

  it('choisit un texte lisible sur chaque couleur de statut', () => {
    expect(readableOn('#ffffff')).toBe('#1b1917')
    expect(readableOn('#3d7a4a')).toBe('#ffffff')
    expect(readableOn('#000000')).toBe('#ffffff')
    expect(readableOn('#9a8f80')).toBe('#1b1917')
    expect(readableOn('#d19a3f')).toBe('#1b1917')
    expect(readableOn('pas une couleur')).toBe('var(--color-on-accent)')
  })
})

describe('statistiques : vue Texte', () => {
  it('analyse le manuscrit entier, puis un chapitre', async () => {
    useStatsStore.setState({ view: 'text' })
    render(<StatsStage />)
    await screen.findByTestId('text-figures')
    expect(api['text']).toHaveBeenLastCalledWith({ kind: 'project' })
    expect(screen.getByTestId('fig-words')).toHaveTextContent('41 200')
    expect(screen.getByTestId('fig-sentences')).toHaveTextContent('2 810')
    expect(screen.getByTestId('fig-average')).toHaveTextContent('14,7')
    expect(screen.getByTestId('fig-vocabulary')).toHaveTextContent('19 %')
    expect(screen.getByTestId('fig-reading')).toHaveTextContent('3')
    expect(screen.getByTestId('frequent-words')).toHaveTextContent('chevalier')
    expect(screen.queryByTestId('repeats')).toBeNull()

    fireEvent.change(screen.getByTestId('text-scope'), { target: { value: '1' } })
    await waitFor(() => expect(api['text']).toHaveBeenLastCalledWith({ kind: 'node', id: 1 }))
  })

  it('les répétitions ne s’affichent que sur demande', async () => {
    useStatsStore.setState({ view: 'text' })
    render(<StatsStage />)
    await screen.findByTestId('text-figures')
    fireEvent.click(screen.getByTestId('show-repeats'))
    expect(screen.getByTestId('echoes')).toHaveTextContent('silence')
    expect(screen.getByTestId('phrases')).toHaveTextContent('au bout du')
  })

  it('revient au manuscrit entier si l’élément choisi disparaît', async () => {
    useStatsStore.setState({ view: 'text', textScope: { kind: 'node', id: 99 } })
    render(<StatsStage />)
    await waitFor(() => expect(useStatsStore.getState().textScope).toEqual({ kind: 'project' }))
  })

  it('prévient quand le texte est tronqué ou vide', async () => {
    api['text']!.mockResolvedValueOnce(ok({ ...TEXT, truncated: true }))
    useStatsStore.setState({ view: 'text' })
    render(<StatsStage />)
    expect(await screen.findByText(/seul son début a été analysé/u)).toBeInTheDocument()
  })

  it('ignore une réponse tardive d’un périmètre abandonné', async () => {
    let release: (v: unknown) => void = () => undefined
    api['text']!.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
    useStatsStore.setState({ view: 'text' })
    render(<StatsStage />)
    await waitFor(() => expect(api['text']).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByTestId('text-scope'), { target: { value: '1' } })
    await screen.findByTestId('text-figures')
    await act(async () => release(ok({ ...TEXT, words: 1 })))
    expect(screen.getByTestId('fig-words')).toHaveTextContent('41 200')
  })
})

describe('statistiques : navigation et préférences', () => {
  it('change de vue depuis le panneau de gauche', () => {
    render(<StatsNav />)
    fireEvent.click(screen.getByTestId('stats-view-plan'))
    expect(useStatsStore.getState().view).toBe('plan')
    expect(screen.getByTestId('stats-view-plan')).toHaveAttribute('aria-current', 'page')
  })

  it('un stockage corrompu ne casse pas les préférences', async () => {
    localStorage.setItem(
      'imagina-stats',
      JSON.stringify({
        state: { view: 'nope', metric: 3, period: { kind: 'custom', from: 'x', to: 'y' } },
        version: 1
      })
    )
    await useStatsStore.persist.rehydrate()
    const s = useStatsStore.getState()
    expect(s.view).toBe('writing')
    expect(s.metric).toBe('words')
    expect(s.period.kind).not.toBe('custom')
  })
})
