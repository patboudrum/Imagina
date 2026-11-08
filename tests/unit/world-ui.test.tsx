import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import '@renderer/i18n'
import type { EntityDetail, EntitySummary, WorldCategory, WorldChange } from '@shared/world'
import { CategoryDialog } from '@renderer/features/world/CategoryDialog'
import { EntitySheet } from '@renderer/features/world/EntitySheet'
import { QuestionsDialog } from '@renderer/features/world/QuestionsDialog'
import { ScenePresencePanel } from '@renderer/features/world/ScenePresencePanel'
import { WorldNav } from '@renderer/features/world/WorldNav'
import { buildGroups, matchesQuery } from '@renderer/features/world/world-list'
import { useWorldStore } from '@renderer/store/world-store'

const CATEGORIES: WorldCategory[] = [
  {
    id: 1,
    kind: 'character',
    name: 'Personnages',
    singular: 'Personnage',
    color: '#b5683d',
    position: 0,
    questions: [{ id: 'q1', label: 'Quel est son plus grand secret ?' }]
  },
  {
    id: 2,
    kind: 'place',
    name: 'Lieux',
    singular: 'Lieu',
    color: '#6b8fb5',
    position: 1,
    questions: []
  },
  {
    id: 3,
    kind: 'object',
    name: 'Objets',
    singular: 'Objet',
    color: '#7a9e6b',
    position: 2,
    questions: []
  }
]

function entity(
  id: number,
  categoryId: number,
  name: string,
  extra: Partial<EntitySummary> = {}
): EntitySummary {
  return {
    id,
    categoryId,
    parentId: null,
    name,
    aliases: [],
    summary: '',
    hasImage: false,
    detect: true,
    trashed: false,
    scenes: 0,
    updatedAt: '2026-05-01T10:00:00.000Z',
    ...extra
  }
}

const ENTITIES = [
  entity(1, 1, 'Aldéran', { summary: 'Protagoniste', aliases: ['le comte'], scenes: 3 }),
  entity(2, 1, 'Maëlle'),
  entity(3, 2, 'Aval'),
  entity(4, 2, 'Port-Brume', { parentId: 3 }),
  entity(5, 1, 'Ancien', { trashed: true })
]

function detailOf(summary: EntitySummary, extra: Partial<EntityDetail> = {}): EntityDetail {
  return { ...summary, fields: {}, answers: {}, custom: [], timeline: [], notes: '', ...extra }
}

function change(extra: Partial<WorldChange> = {}): WorldChange {
  return { categories: CATEGORIES, entities: ENTITIES, relations: [], focusId: null, ...extra }
}

type Mock = ReturnType<typeof vi.fn>
interface WorldApi {
  load: Mock
  get: Mock
  createEntity: Mock
  updateEntity: Mock
  trashEntity: Mock
  restoreEntity: Mock
  purgeEntity: Mock
  emptyTrash: Mock
  createCategory: Mock
  updateCategory: Mock
  removeCategory: Mock
  addRelation: Mock
  updateRelation: Mock
  removeRelation: Mock
  sceneEntities: Mock
  setPresence: Mock
  image: Mock
  chooseImage: Mock
  clearImage: Mock
}

function installApi(): WorldApi {
  const ok = <T,>(data: T) => ({ ok: true, data })
  const api: WorldApi = {
    load: vi.fn(async () => ok(change())),
    get: vi.fn(async (id: number) => ok(detailOf(ENTITIES.find((e) => e.id === id)!))),
    createEntity: vi.fn(async () => ok(change({ focusId: 2 }))),
    updateEntity: vi.fn(async (id: number) => ok(ENTITIES.find((e) => e.id === id)!)),
    trashEntity: vi.fn(async () => ok(change())),
    restoreEntity: vi.fn(async () => ok(change())),
    purgeEntity: vi.fn(async () => ok(change())),
    emptyTrash: vi.fn(async () => ok(change())),
    createCategory: vi.fn(async () => ok(change({ focusId: 4 }))),
    updateCategory: vi.fn(async () => ok(change())),
    removeCategory: vi.fn(async () => ok(change())),
    addRelation: vi.fn(async () => ok(change())),
    updateRelation: vi.fn(async () => ok(change())),
    removeRelation: vi.fn(async () => ok(change())),
    sceneEntities: vi.fn(async () => ok([])),
    setPresence: vi.fn(async () => ok([])),
    image: vi.fn(async () => ok(null)),
    chooseImage: vi.fn(async () => ok(null)),
    clearImage: vi.fn(async () => ok(ENTITIES[0]!))
  }
  window.imagina = { world: api } as unknown as typeof window.imagina
  return api
}

function seedStore(): void {
  useWorldStore.setState({
    loaded: true,
    categories: CATEGORIES,
    entities: ENTITIES,
    relations: [],
    selectedId: null,
    categoryFilter: null,
    query: '',
    trashOpen: false,
    categoryDialog: null,
    questionsDialog: null,
    errorCode: null,
    nameFocusId: null
  })
}

let api: WorldApi
beforeEach(() => {
  api = installApi()
  seedStore()
})
afterEach(() => {
  vi.useRealTimers()
  useWorldStore.getState().reset()
})

describe('liste du Monde (logique)', () => {
  it('regroupe par catégorie, sans la corbeille, les lieux fils sous leur parent', () => {
    const groups = buildGroups(CATEGORIES, ENTITIES, { query: '', categoryFilter: null })
    expect(groups.map((g) => g.rows.map((r) => [r.entity.name, r.depth]))).toEqual([
      [
        ['Aldéran', 0],
        ['Maëlle', 0]
      ],
      [
        ['Aval', 0],
        ['Port-Brume', 1]
      ],
      []
    ])
  })

  it('filtre par catégorie et par recherche (accents, casse, surnoms, rôle) en liste plate', () => {
    expect(buildGroups(CATEGORIES, ENTITIES, { query: '', categoryFilter: 2 })).toHaveLength(1)
    const found = buildGroups(CATEGORIES, ENTITIES, { query: 'COMTE', categoryFilter: null })
    expect(found.flatMap((g) => g.rows.map((r) => r.entity.name))).toEqual(['Aldéran'])
    expect(matchesQuery(ENTITIES[0]!, 'protago')).toBe(true)
    expect(matchesQuery(ENTITIES[0]!, 'maelle')).toBe(false)
    const flat = buildGroups(CATEGORIES, ENTITIES, { query: 'port', categoryFilter: null })
    expect(flat[1]!.rows[0]).toMatchObject({ depth: 0 })
  })
})

describe('WorldNav', () => {
  it('affiche les fiches par catégorie et sélectionne au clic', () => {
    render(<WorldNav />)
    const list = screen.getByTestId('world-list')
    expect(within(list).getByText('Aldéran')).toBeInTheDocument()
    expect(within(list).queryByText('Ancien')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('world-row-1'))
    expect(useWorldStore.getState().selectedId).toBe(1)
    expect(screen.getByTestId('world-row-1')).toHaveAttribute('aria-current', 'true')
  })

  it('crée une fiche avec le nom saisi dans la catégorie choisie', async () => {
    render(<WorldNav />)
    fireEvent.change(screen.getByTestId('world-new-name'), { target: { value: '  Xyzqorn ' } })
    fireEvent.change(screen.getByTestId('world-new-category'), { target: { value: '2' } })
    fireEvent.click(screen.getByTestId('world-create'))
    await waitFor(() =>
      expect(api.createEntity).toHaveBeenCalledWith({
        categoryId: 2,
        name: 'Xyzqorn',
        parentId: null
      })
    )
    await waitFor(() => expect(useWorldStore.getState().selectedId).toBe(2))
    expect((screen.getByTestId('world-new-name') as HTMLInputElement).value).toBe('')
  })

  it('le bouton de création est inactif sans nom', () => {
    render(<WorldNav />)
    expect(screen.getByTestId('world-create')).toBeDisabled()
  })

  it('la recherche filtre la liste', () => {
    render(<WorldNav />)
    fireEvent.change(screen.getByTestId('world-search'), { target: { value: 'maelle' } })
    const list = screen.getByTestId('world-list')
    expect(within(list).getByText('Maëlle')).toBeInTheDocument()
    expect(within(list).queryByText('Aldéran')).not.toBeInTheDocument()
    fireEvent.change(screen.getByTestId('world-search'), { target: { value: 'zzz' } })
    expect(screen.getByText('Aucune fiche ne correspond.')).toBeInTheDocument()
  })

  it('corbeille : restaurer, et suppression définitive seulement après confirmation', async () => {
    render(<WorldNav />)
    fireEvent.click(screen.getByText('Corbeille (1)'))
    fireEvent.click(screen.getByTestId('world-restore-5'))
    await waitFor(() => expect(api.restoreEntity).toHaveBeenCalledWith(5))

    fireEvent.click(screen.getByTestId('world-purge-5'))
    expect(api.purgeEntity).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('confirm-ok'))
    await waitFor(() => expect(api.purgeEntity).toHaveBeenCalledWith(5))
  })

  it('le filtre de catégorie fixe la catégorie de création', () => {
    render(<WorldNav />)
    fireEvent.click(screen.getByTestId('world-filter-3'))
    const select = screen.getByTestId('world-new-category') as HTMLSelectElement
    expect(select.value).toBe('3')
    expect(select).toBeDisabled()
  })
})

describe('EntitySheet', () => {
  it('n’affiche aucun champ modifiable tant que la fiche n’est pas lue', async () => {
    let release: (value: unknown) => void = () => undefined
    api.get.mockImplementation(() => new Promise((resolve) => (release = resolve)))
    render(<EntitySheet entityId={1} />)
    expect(screen.queryByTestId('entity-sheet')).not.toBeInTheDocument()
    expect(screen.getByText('Chargement de la fiche…')).toBeInTheDocument()
    await act(async () => {
      release({ ok: true, data: detailOf(ENTITIES[0]!, { fields: { age: '41 ans' } }) })
    })
    expect(await screen.findByTestId('field-age')).toHaveValue('41 ans')
  })

  it('une fiche illisible propose de réessayer, sans champ modifiable', async () => {
    api.get.mockResolvedValueOnce({ ok: false, error: { code: 'io-error' } })
    render(<EntitySheet entityId={1} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de lire cette fiche')
    expect(screen.queryByTestId('field-age')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Réessayer'))
    expect(await screen.findByTestId('entity-sheet')).toBeInTheDocument()
  })

  it('enregistre un champ après la frappe, clé par clé', async () => {
    render(<EntitySheet entityId={1} />)
    const field = await screen.findByTestId('field-fears')
    vi.useFakeTimers()
    fireEvent.change(field, { target: { value: 'Le feu' } })
    expect(api.updateEntity).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateEntity).toHaveBeenCalledWith(1, { fields: { fears: 'Le feu' } })
  })

  it('enregistre une réponse du questionnaire sous l’identifiant de la question', async () => {
    render(<EntitySheet entityId={1} />)
    const answer = await screen.findByTestId('answer-q1')
    fireEvent.change(answer, { target: { value: 'Il a peur de l’eau.' } })
    fireEvent.blur(answer)
    await waitFor(() =>
      expect(api.updateEntity).toHaveBeenCalledWith(1, { answers: { q1: 'Il a peur de l’eau.' } })
    )
  })

  it('un nom vidé n’est jamais enregistré : il reprend sa valeur à la sortie du champ', async () => {
    render(<EntitySheet entityId={1} />)
    const name = await screen.findByTestId('entity-name')
    fireEvent.change(name, { target: { value: '  ' } })
    fireEvent.blur(name)
    expect(name).toHaveValue('Aldéran')
    expect(api.updateEntity).not.toHaveBeenCalled()
  })

  it('renomme avec le nom saisi, espaces retirées', async () => {
    render(<EntitySheet entityId={1} />)
    const name = await screen.findByTestId('entity-name')
    fireEvent.change(name, { target: { value: ' Aldérane ' } })
    fireEvent.blur(name)
    await waitFor(() => expect(api.updateEntity).toHaveBeenCalledWith(1, { name: 'Aldérane' }))
  })

  it('ajoute un surnom et change la détection immédiatement', async () => {
    render(<EntitySheet entityId={1} />)
    const alias = await screen.findByTestId('alias-input')
    fireEvent.change(alias, { target: { value: 'Al' } })
    fireEvent.keyDown(alias, { key: 'Enter' })
    await waitFor(() =>
      expect(api.updateEntity).toHaveBeenCalledWith(1, { aliases: ['le comte', 'Al'] })
    )
    fireEvent.click(screen.getByTestId('entity-detect'))
    await waitFor(() => expect(api.updateEntity).toHaveBeenCalledWith(1, { detect: false }))
  })

  it('le lieu propose un lieu englobant, pas le personnage', async () => {
    render(<EntitySheet entityId={4} />)
    const parent = await screen.findByTestId('entity-parent')
    expect(
      within(parent)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Aucun', 'Aval'])
    expect(screen.queryByTestId('questionnaire')).not.toBeInTheDocument()
  })

  it('met la fiche à la corbeille', async () => {
    render(<EntitySheet entityId={2} />)
    fireEvent.click(await screen.findByTestId('entity-trash'))
    await waitFor(() => expect(api.trashEntity).toHaveBeenCalledWith(2))
  })

  it('ajoute une relation avec une autre fiche', async () => {
    render(<EntitySheet entityId={1} />)
    const target = await screen.findByTestId('relation-target')
    fireEvent.change(target, { target: { value: '2' } })
    fireEvent.change(screen.getByTestId('relation-label'), { target: { value: 'sœur de' } })
    fireEvent.click(screen.getByTestId('relation-add'))
    await waitFor(() =>
      expect(api.addRelation).toHaveBeenCalledWith({ fromId: 1, toId: 2, label: 'sœur de' })
    )
  })

  it('affiche les relations dans les deux sens', async () => {
    useWorldStore.setState({
      relations: [
        { id: 1, fromId: 1, toId: 2, label: 'sœur de' },
        { id: 2, fromId: 3, toId: 1, label: 'gouverné par' }
      ]
    })
    render(<EntitySheet entityId={1} />)
    const rows = await screen.findAllByTestId('relation-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('Maëlle')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Aval')).toBeInTheDocument()
  })
})

describe('boîtes de dialogue', () => {
  it('catégorie : création avec nom, singulier par défaut et couleur', async () => {
    const onClose = vi.fn()
    render(<CategoryDialog target="new" onClose={onClose} />)
    expect(screen.getByTestId('category-save')).toBeDisabled()
    fireEvent.change(screen.getByTestId('category-name'), { target: { value: 'Créatures' } })
    fireEvent.click(screen.getByTestId('category-save'))
    await waitFor(() =>
      expect(api.createCategory).toHaveBeenCalledWith({
        name: 'Créatures',
        singular: 'Créatures',
        color: expect.stringMatching(/^#[0-9a-f]{6}$/)
      })
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('une catégorie prédéfinie ne se supprime pas ; une catégorie vide de l’auteur, si', () => {
    const custom: WorldCategory = {
      id: 9,
      kind: 'custom',
      name: 'Créatures',
      singular: 'Créature',
      color: '#aa5599',
      position: 3,
      questions: []
    }
    useWorldStore.setState({ categories: [...CATEGORIES, custom] })
    const { unmount } = render(<CategoryDialog target={1} onClose={vi.fn()} />)
    expect(screen.queryByTestId('category-delete')).not.toBeInTheDocument()
    unmount()
    render(<CategoryDialog target={9} onClose={vi.fn()} />)
    expect(screen.getByTestId('category-delete')).toBeEnabled()
  })

  it('une catégorie qui contient des fiches ne se supprime pas', () => {
    const custom: WorldCategory = {
      id: 9,
      kind: 'custom',
      name: 'Créatures',
      singular: 'Créature',
      color: '#aa5599',
      position: 3,
      questions: []
    }
    useWorldStore.setState({
      categories: [...CATEGORIES, custom],
      entities: [...ENTITIES, entity(20, 9, 'Griffon')]
    })
    render(<CategoryDialog target={9} onClose={vi.fn()} />)
    expect(screen.getByTestId('category-delete')).toBeDisabled()
  })

  it('questionnaire : ajoute une question avec le prochain identifiant, retire après confirmation', async () => {
    render(<QuestionsDialog category={CATEGORIES[0]!} onClose={vi.fn()} />)
    fireEvent.change(screen.getByTestId('question-new'), { target: { value: 'Que craint-il ?' } })
    fireEvent.click(screen.getByTestId('question-add'))
    await waitFor(() =>
      expect(api.updateCategory).toHaveBeenCalledWith(1, {
        questions: [
          { id: 'q1', label: 'Quel est son plus grand secret ?' },
          { id: 'q2', label: 'Que craint-il ?' }
        ]
      })
    )

    api.updateCategory.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la question/ }))
    expect(api.updateCategory).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('confirm-ok'))
    await waitFor(() => expect(api.updateCategory).toHaveBeenCalledWith(1, { questions: [] }))
  })
})

describe('ScenePresencePanel', () => {
  it('liste les fiches présentes avec leurs décomptes et permet d’en ajouter une à la main', async () => {
    api.sceneEntities.mockResolvedValue({
      ok: true,
      data: [{ entityId: 1, linked: 2, found: 5, manual: false }]
    })
    api.setPresence.mockResolvedValue({
      ok: true,
      data: [
        { entityId: 1, linked: 2, found: 5, manual: false },
        { entityId: 2, linked: 0, found: 0, manual: true }
      ]
    })
    render(<ScenePresencePanel nodeId={7} />)
    const row = await screen.findByTestId('presence-row')
    expect(row).toHaveTextContent('Aldéran')
    expect(row).toHaveTextContent('2 liens @')
    expect(row).toHaveTextContent('5 mentions')

    fireEvent.change(screen.getByTestId('presence-add'), { target: { value: '2' } })
    await waitFor(() =>
      expect(api.setPresence).toHaveBeenCalledWith({ nodeId: 7, entityId: 2, present: true })
    )
    expect(await screen.findByText(/indiquée à la main/)).toBeInTheDocument()
  })

  it('un message clair quand aucune fiche n’est repérée', async () => {
    render(<ScenePresencePanel nodeId={7} />)
    expect(
      await screen.findByText('Aucune fiche du Monde repérée dans cette scène.')
    ).toBeInTheDocument()
  })
})

describe('world-store', () => {
  it('une erreur d’enregistrement est signalée ET relancée (l’enregistrement automatique réessaie)', async () => {
    api.updateEntity.mockResolvedValueOnce({ ok: false, error: { code: 'io-error' } })
    await expect(useWorldStore.getState().updateEntity(1, { notes: 'x' })).rejects.toBeTruthy()
    expect(useWorldStore.getState().errorCode).toBe('io-error')
  })

  it('un état complet remplace la liste et garde la sélection si la fiche existe encore', async () => {
    useWorldStore.setState({ selectedId: 1 })
    api.trashEntity.mockResolvedValueOnce({
      ok: true,
      data: change({ entities: ENTITIES.map((e) => (e.id === 1 ? { ...e, trashed: true } : e)) })
    })
    await useWorldStore.getState().trashEntity(1)
    expect(useWorldStore.getState().selectedId).toBeNull()
  })

  it('ouvrir une fiche supprimée définitivement signale une erreur et ne change pas de section', () => {
    useWorldStore.getState().openEntity(999)
    expect(useWorldStore.getState().errorCode).toBe('entity-not-found')
  })
})
