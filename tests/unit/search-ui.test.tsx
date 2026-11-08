import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import i18n from '@renderer/i18n'
import type { PlanChange } from '@shared/project'
import type {
  ReplaceBatch,
  SavedSearch,
  SearchGroup,
  SearchHit,
  SearchQuery,
  SearchResults
} from '@shared/search'
import { defaultSearchQuery } from '@shared/search'
import { buildCommands, filterCommands } from '@renderer/features/commands/commands'
import { SearchPanel } from '@renderer/features/search/SearchPanel'
import { stepHit } from '@renderer/features/search/search-actions'
import { findRevealRange } from '@renderer/features/editor/reveal-range'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { replaceCount, useSearchStore } from '@renderer/store/search-store'
import { useUiStore } from '@renderer/store/ui-store'
import { Schema } from '@tiptap/pm/model'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

function hit(key: string, extra: Partial<SearchHit> = {}): SearchHit {
  return {
    key,
    field: 'text',
    detail: '',
    block: 0,
    start: 4,
    end: 9,
    before: 'Le ',
    match: 'phare',
    after: ' brille',
    ...extra
  }
}

function group(id: number, title: string, hits: SearchHit[], extra: Partial<SearchGroup> = {}) {
  return {
    source: 'manuscript',
    target: 'node',
    id,
    title,
    path: 'Partie › Chapitre',
    revision: `2026-05-0${id}T10:00:00.000Z`,
    hitCount: hits.length,
    hits,
    ...extra
  } as SearchGroup
}

const RESULTS: SearchResults = {
  groups: [
    group(1, 'Le port', [hit('text::0:4'), hit('text::2:10', { block: 2, start: 10, end: 15 })]),
    group(2, 'La falaise', [hit('title::0:3', { field: 'title' })]),
    group(7, 'Aldéran', [hit('name::0:0', { field: 'name' })], {
      source: 'world',
      target: 'entity',
      path: 'Personnage'
    })
  ],
  totalHits: 4,
  truncated: false,
  elapsedMs: 3
}

const PLAN: PlanChange = { nodes: [], projectWordCount: 0, focusId: null, contentChanged: true }

function installApi(results: SearchResults = RESULTS): Record<string, Mock> {
  const api: Record<string, Mock> = {
    run: vi.fn(async () => ok(results)),
    replace: vi.fn(async () => ok({ batchId: 3, hits: 3, nodes: 2, stale: 0, change: PLAN })),
    batches: vi.fn(async () => ok([] as ReplaceBatch[])),
    undo: vi.fn(async () => ok({ restored: 2, skipped: 0, change: PLAN })),
    savedList: vi.fn(async () => ok([] as SavedSearch[])),
    savedCreate: vi.fn(async (name: string, query: SearchQuery) =>
      ok([{ id: 1, name, query, position: 0 }] as SavedSearch[])
    ),
    savedUpdate: vi.fn(async () => ok([] as SavedSearch[])),
    savedDelete: vi.fn(async () => ok([] as SavedSearch[]))
  }
  window.imagina = { search: api } as unknown as typeof window.imagina
  return api
}

let api: Record<string, Mock>

beforeEach(() => {
  api = installApi()
  useSearchStore.getState().reset()
  useProjectStore.setState({
    statuses: [{ id: 1, name: 'Premier jet', color: '#000', position: 0 }],
    tags: [],
    nodes: [],
    selectedNodeId: null
  })
  useUiStore.setState({ section: 'monde' })
  useCartableStore.getState().setView('cards')
})
afterEach(() => {
  vi.useRealTimers()
  useSearchStore.getState().reset()
})

describe('panneau de recherche', () => {
  it('ne s’affiche que quand il est ouvert, avec le champ actif', () => {
    render(<SearchPanel />)
    expect(screen.queryByTestId('search-panel')).toBeNull()
    act(() => useSearchStore.getState().openPanel())
    expect(screen.getByTestId('search-panel')).toBeInTheDocument()
    expect(screen.getByTestId('search-input')).toHaveFocus()
    expect(screen.getByTestId('search-status')).toHaveTextContent('Saisissez')
  })

  it('cherche après la frappe (une seule fois) et groupe les résultats', async () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel())
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'p' } })
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'ph' } })
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'phare' } })
    await waitFor(() => expect(screen.getByTestId('search-results')).toBeInTheDocument(), {
      timeout: 2000
    })
    expect(api['run']).toHaveBeenCalledTimes(1)
    expect(api['run']).toHaveBeenCalledWith(expect.objectContaining({ text: 'phare' }), null)
    expect(screen.getByTestId('search-status')).toHaveTextContent('4 occurrences dans 3 éléments')
    expect(screen.getAllByTestId('search-hit')).toHaveLength(4)
    expect(screen.getAllByText('phare')[0]!.tagName).toBe('MARK')
  })

  it('les options changent la requête', async () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: 'x' }))
    await waitFor(() => expect(api['run']).toHaveBeenCalledTimes(1), { timeout: 2000 })
    const regex = screen.getByTestId('search-opt-regex')
    expect(regex).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(regex)
    expect(regex).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(api['run']).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(api['run']!.mock.calls[1]![0].options.regex).toBe(true)
  })

  it('signale une erreur de motif sans planter', async () => {
    api['run']!.mockResolvedValueOnce({ ok: false, error: { code: 'search-invalid-pattern' } })
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: '(' }))
    await waitFor(
      () => expect(screen.getByTestId('search-status')).toHaveTextContent('expression régulière'),
      { timeout: 2000 }
    )
    expect(screen.queryByTestId('search-results')).toBeNull()
  })

  it('Échap ferme le panneau', () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel())
    fireEvent.keyDown(screen.getByTestId('search-input'), { key: 'Escape' })
    expect(screen.queryByTestId('search-panel')).toBeNull()
  })

  it('un clic sur un résultat ouvre la scène et demande l’affichage de l’occurrence', async () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: 'phare' }))
    await waitFor(() => expect(screen.getAllByTestId('search-hit').length).toBe(4), {
      timeout: 2000
    })
    fireEvent.click(screen.getAllByTestId('search-hit')[1]!)
    expect(useProjectStore.getState().selectedNodeId).toBe(1)
    expect(useUiStore.getState().section).toBe('cartable')
    expect(useCartableStore.getState().view).toBe('write')
    expect(useSearchStore.getState().reveal).toMatchObject({
      nodeId: 1,
      block: 2,
      start: 10,
      end: 15
    })
    // Un résultat dans le titre ne demande pas de curseur dans le texte.
    useSearchStore.setState({ reveal: null })
    fireEvent.click(screen.getAllByTestId('search-hit')[2]!)
    expect(useProjectStore.getState().selectedNodeId).toBe(2)
    expect(useSearchStore.getState().reveal).toBeNull()
  })

  it('passe d’une occurrence à l’autre, en boucle', async () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: 'phare' }))
    await waitFor(() => expect(screen.getAllByTestId('search-hit').length).toBe(4), {
      timeout: 2000
    })
    expect(stepHit(1)).toBe(true)
    expect(useSearchStore.getState().current).toMatchObject({ id: 1, key: 'text::0:4' })
    stepHit(1)
    stepHit(1)
    stepHit(1)
    expect(useSearchStore.getState().current).toMatchObject({ target: 'entity', id: 7 })
    stepHit(1)
    expect(useSearchStore.getState().current).toMatchObject({ id: 1, key: 'text::0:4' })
    stepHit(-1)
    expect(useSearchStore.getState().current).toMatchObject({ target: 'entity', id: 7 })
  })

  it('exclure une scène de la recherche ajoute un filtre et relance', async () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: 'phare' }))
    await waitFor(() => expect(screen.getAllByTestId('search-hit').length).toBe(4), {
      timeout: 2000
    })
    fireEvent.click(screen.getByRole('button', { name: /Exclure « Le port »/u }))
    await waitFor(() => expect(api['run']).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(api['run']!.mock.calls[1]![0].filters.excludedNodeIds).toEqual([1])
  })
})

describe('remplacement', () => {
  async function openReplace(): Promise<void> {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: 'phare', replace: true }))
    await waitFor(() => expect(screen.getByTestId('search-results')).toBeInTheDocument(), {
      timeout: 2000
    })
  }

  it('affiche l’aperçu et demande le texte de remplacement au processus principal', async () => {
    await openReplace()
    fireEvent.change(screen.getByTestId('search-replace-input'), { target: { value: 'phare' } })
    await waitFor(() => expect(api['run']).toHaveBeenLastCalledWith(expect.anything(), 'phare'), {
      timeout: 2000
    })
  })

  it('compte les occurrences du plan seulement, et respecte les cases décochées', async () => {
    await openReplace()
    // 3 occurrences dans le plan (2 + 1) ; la fiche est en lecture seule.
    expect(screen.getByTestId('search-replace-all')).toHaveTextContent('Remplacer 3 occurrences')
    const checks = screen.getAllByRole('checkbox', { name: 'Remplacer cette occurrence' })
    expect(checks).toHaveLength(3)
    fireEvent.click(checks[0]!)
    expect(screen.getByTestId('search-replace-all')).toHaveTextContent('Remplacer 2 occurrences')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Remplacer dans « La falaise »' }))
    expect(screen.getByTestId('search-replace-all')).toHaveTextContent('Remplacer 1 occurrence')
  })

  it('demande confirmation puis envoie les éléments vus, les exclusions, et recharge l’éditeur', async () => {
    await openReplace()
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Remplacer cette occurrence' })[0]!)
    fireEvent.click(screen.getByTestId('search-replace-all'))
    expect(api['replace']).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText(/Remplacer 2 occurrences/u)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remplacer' }))
    await waitFor(() => expect(api['replace']).toHaveBeenCalledTimes(1))
    const request = api['replace']!.mock.calls[0]![0]
    expect(request.excluded).toEqual(['1|text::0:4'])
    expect(request.revisions).toEqual({
      '1': '2026-05-01T10:00:00.000Z',
      '2': '2026-05-02T10:00:00.000Z'
    })
    await waitFor(() => expect(screen.getByTestId('search-notice')).toBeInTheDocument())
    expect(screen.getByTestId('search-notice')).toHaveTextContent('3 occurrence(s) remplacée(s)')
    expect(useProjectStore.getState().editorRevision).toBe(1)
  })

  it('annuler la confirmation ne remplace rien', async () => {
    await openReplace()
    fireEvent.click(screen.getByTestId('search-replace-all'))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler' })
    )
    expect(api['replace']).not.toHaveBeenCalled()
  })

  it('annule un remplacement récent', async () => {
    api['batches']!.mockResolvedValue(
      ok([
        {
          id: 3,
          search: 'phare',
          replacement: 'fanal',
          hits: 3,
          nodes: 2,
          createdAt: '2026-05-01T10:00:00.000Z',
          undone: false
        }
      ])
    )
    await openReplace()
    await waitFor(() => expect(screen.getByTestId('search-undo')).toBeInTheDocument())
    fireEvent.click(screen.getByTestId('search-undo'))
    await waitFor(() => expect(api['undo']).toHaveBeenCalledWith(3))
    await waitFor(() =>
      expect(screen.getByTestId('search-notice')).toHaveTextContent('Remplacement annulé')
    )
  })

  it('replaceCount compte tout un élément même si ses occurrences ne sont pas toutes détaillées', () => {
    const big = group(1, 'Gros', [hit('a'), hit('b')], { hitCount: 10 })
    const results: SearchResults = { ...RESULTS, groups: [big] }
    expect(replaceCount(results, [])).toBe(10)
    expect(replaceCount(results, ['1|a'])).toBe(9)
    expect(replaceCount(results, ['1|*'])).toBe(0)
  })
})

describe('recherches enregistrées', () => {
  it('enregistre la recherche actuelle, puis la relance', async () => {
    render(<SearchPanel />)
    act(() => useSearchStore.getState().openPanel({ text: 'phare' }))
    await waitFor(() => expect(api['run']).toHaveBeenCalledTimes(1), { timeout: 2000 })
    fireEvent.click(screen.getByTestId('search-saved-toggle'))
    fireEvent.change(screen.getByTestId('search-saved-name'), { target: { value: 'Phares' } })
    fireEvent.click(screen.getByTestId('search-saved-save'))
    await waitFor(() => expect(api['savedCreate']).toHaveBeenCalled())
    expect(api['savedCreate']!.mock.calls[0]![0]).toBe('Phares')
    expect(api['savedCreate']!.mock.calls[0]![1].text).toBe('phare')
    await waitFor(() => expect(screen.getByTestId('search-saved-run')).toHaveTextContent('Phares'))

    act(() => useSearchStore.getState().setText('autre'))
    fireEvent.click(screen.getByTestId('search-saved-run'))
    expect((screen.getByTestId('search-input') as HTMLInputElement).value).toBe('phare')
  })

  it('la palette propose les recherches enregistrées et les commandes de recherche', () => {
    useSearchStore.setState({
      saved: [
        { id: 4, name: 'Dialogues', query: { ...defaultSearchQuery(), text: '—' }, position: 0 }
      ]
    })
    const commands = buildCommands(i18n.t.bind(i18n))
    const found = filterCommands(commands, 'recherche enregistree dialogues')
    expect(found.map((c) => c.id)).toEqual(['saved-search-4'])
    found[0]!.run()
    expect(useSearchStore.getState().open).toBe(true)
    expect(useSearchStore.getState().query.text).toBe('—')
    expect(filterCommands(commands, 'rechercher remplacer').map((c) => c.id)).toContain(
      'search-replace'
    )
    expect(filterCommands(commands, 'rechercher dans le projet').map((c) => c.id)).toContain(
      'search-project'
    )
  })
})

describe('position d’une occurrence dans l’éditeur', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: { group: 'block', content: 'inline*' },
      blockquote: { group: 'block', content: 'block+' },
      hardBreak: { group: 'inline', inline: true, selectable: false },
      text: { group: 'inline' }
    }
  })
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [schema.text('un')]),
    schema.node('paragraph'),
    schema.node('blockquote', null, [
      schema.node('paragraph', null, [
        schema.text('deux'),
        schema.node('hardBreak'),
        schema.text('trois')
      ])
    ])
  ])

  it('retrouve le bloc par son numéro, y compris vide ou imbriqué, saut de ligne compris', () => {
    // Texte du bloc 2 : « deux\ntrois » ; « trois » commence à 5.
    const range = findRevealRange(doc, 2, 5, 10)!
    expect(doc.textBetween(range.from, range.to, '\n')).toBe('trois')
    expect(findRevealRange(doc, 0, 0, 2)).toEqual({ from: 1, to: 3 })
    expect(findRevealRange(doc, 1, 0, 1)).toBeNull() // bloc vide
    expect(findRevealRange(doc, 9, 0, 1)).toBeNull() // bloc inexistant
    expect(findRevealRange(doc, 0, 0, 99)).toBeNull() // hors du bloc
  })
})
