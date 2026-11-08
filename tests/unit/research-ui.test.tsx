import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import '@renderer/i18n'
import type {
  ResearchChange,
  ResearchFolder,
  ResearchItemSummary,
  ResearchLink
} from '@shared/research'
import { ImageViewer } from '@renderer/features/research/ImageViewer'
import { ItemView } from '@renderer/features/research/ItemView'
import { LinkedResearch } from '@renderer/features/research/LinkedResearch'
import { PreviewView } from '@renderer/features/research/PreviewView'
import { ReferencePanel } from '@renderer/features/research/ReferencePanel'
import { ResearchNav } from '@renderer/features/research/ResearchNav'
import { UrlField } from '@renderer/features/research/UrlField'
import { useProjectStore } from '@renderer/store/project-store'
import { useReferenceStore } from '@renderer/store/reference-store'
import { useResearchStore } from '@renderer/store/research-store'

const FOLDERS: ResearchFolder[] = [
  { id: 1, name: 'Histoire', position: 0 },
  { id: 2, name: 'Cartes', position: 1 }
]

function item(
  id: number,
  kind: ResearchItemSummary['kind'],
  title: string,
  extra: Partial<ResearchItemSummary> = {}
): ResearchItemSummary {
  return {
    id,
    kind,
    folderId: null,
    title,
    url: '',
    source: '',
    caption: '',
    excerpt: '',
    fileName: '',
    fileSize: 0,
    tagIds: [],
    trashed: false,
    createdAt: `2026-05-0${id}T10:00:00.000Z`,
    updatedAt: `2026-05-0${id}T10:00:00.000Z`,
    ...extra
  }
}

const ITEMS: ResearchItemSummary[] = [
  item(1, 'note', 'Armes de siège', { excerpt: 'Le trébuchet lance', folderId: 1 }),
  item(2, 'url', 'Article', { url: 'https://www.exemple.fr/a', folderId: 1 }),
  item(3, 'image', 'Carte', { fileName: 'carte.png', fileSize: 2048, folderId: 2 }),
  item(4, 'quote', 'Sur la guerre', { source: 'Clausewitz' }),
  item(5, 'note', 'Ancienne note', { trashed: true })
]

const LINKS: ResearchLink[] = [{ itemId: 1, kind: 'node', targetId: 10 }]

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

function change(extra: Partial<ResearchChange> = {}): ResearchChange {
  return { folders: FOLDERS, items: ITEMS, links: LINKS, focusId: null, ...extra }
}

function installApi(): Record<string, Mock> {
  const api: Record<string, Mock> = {
    load: vi.fn(async () => ok(change())),
    get: vi.fn(async (id: number) => ok({ id, body: `Texte du document ${id}` })),
    create: vi.fn(async () => ok(change({ focusId: 1 }))),
    update: vi.fn(async (id: number) => ok(ITEMS.find((i) => i.id === id)!)),
    setTags: vi.fn(async (id: number) => ok(ITEMS.find((i) => i.id === id)!)),
    importFiles: vi.fn(async () => ok({ change: change(), imported: 1, failed: 0 })),
    chooseFiles: vi.fn(async () => ok(null)),
    trash: vi.fn(async () => ok(change())),
    restore: vi.fn(async () => ok(change())),
    purge: vi.fn(async () => ok(change())),
    emptyTrash: vi.fn(async () => ok(change())),
    createFolder: vi.fn(async () => ok(change())),
    renameFolder: vi.fn(async () => ok(change())),
    deleteFolder: vi.fn(async () => ok(change())),
    link: vi.fn(async () => ok(change())),
    unlink: vi.fn(async () => ok(change())),
    file: vi.fn(async () => ok(null)),
    preview: vi.fn(async () => ok(null)),
    reveal: vi.fn(async () => ok(null)),
    openUrl: vi.fn(async () => ok(null))
  }
  window.imagina = { research: api } as unknown as typeof window.imagina
  return api
}

function seed(extra: Partial<ReturnType<typeof useResearchStore.getState>> = {}): void {
  useResearchStore.setState({
    loaded: true,
    folders: FOLDERS,
    items: ITEMS,
    links: LINKS,
    selectedId: null,
    folderFilter: 'all',
    kindFilter: [],
    tagFilter: null,
    query: '',
    sort: 'title',
    trashOpen: false,
    importing: false,
    importReport: null,
    errorCode: null,
    ...extra
  })
}

let api: Record<string, Mock>
beforeEach(() => {
  api = installApi()
  seed()
  useReferenceStore.getState().reset()
  useProjectStore.setState({ tags: [], nodes: [], selectedNodeId: null })
})
afterEach(() => {
  vi.useRealTimers()
  useResearchStore.getState().reset()
})

const rows = (): string[] =>
  screen
    .getAllByTestId(/^research-row-/u)
    .map((row) => row.querySelector('.research-row__title')?.textContent ?? '')

describe('ResearchNav', () => {
  it('liste les documents actifs triés, sans la corbeille', () => {
    render(<ResearchNav />)
    expect(rows()).toEqual(['Armes de siège', 'Article', 'Carte', 'Sur la guerre'])
    expect(screen.queryByText('Ancienne note')).not.toBeInTheDocument()
  })

  it('la corbeille est repliée par défaut et se déplie', () => {
    render(<ResearchNav />)
    expect(screen.queryByTestId('research-restore-5')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('research-trash-toggle'))
    expect(screen.getByTestId('research-restore-5')).toBeInTheDocument()
  })

  it('seconde ligne : domaine, nom du fichier, source', () => {
    render(<ResearchNav />)
    expect(screen.getByTestId('research-row-2')).toHaveTextContent('exemple.fr')
    expect(screen.getByTestId('research-row-3')).toHaveTextContent('carte.png')
    expect(screen.getByTestId('research-row-4')).toHaveTextContent('Clausewitz')
  })

  it('sélectionne au clic', () => {
    render(<ResearchNav />)
    fireEvent.click(screen.getByTestId('research-row-3'))
    expect(useResearchStore.getState().selectedId).toBe(3)
    expect(screen.getByTestId('research-row-3')).toHaveAttribute('aria-current', 'true')
  })

  it('recherche sans tenir compte des accents ni de la casse', () => {
    render(<ResearchNav />)
    fireEvent.change(screen.getByTestId('research-search'), { target: { value: 'TREBUCHET' } })
    expect(rows()).toEqual(['Armes de siège'])
    fireEvent.change(screen.getByTestId('research-search'), { target: { value: 'zzz' } })
    expect(screen.getByText('Aucun document ne correspond.')).toBeInTheDocument()
  })

  it('filtre par dossier, avec les décomptes', () => {
    render(<ResearchNav />)
    expect(screen.getByTestId('research-folder-all')).toHaveTextContent('4')
    expect(screen.getByTestId('research-folder-none')).toHaveTextContent('1')
    expect(screen.getByTestId('research-folder-1')).toHaveTextContent('2')
    fireEvent.click(screen.getByTestId('research-folder-1'))
    expect(rows()).toEqual(['Armes de siège', 'Article'])
    fireEvent.click(screen.getByTestId('research-folder-none'))
    expect(rows()).toEqual(['Sur la guerre'])
  })

  it('filtre par type et change le tri', () => {
    render(<ResearchNav />)
    fireEvent.change(screen.getByTestId('research-kind-filter'), { target: { value: 'note' } })
    expect(rows()).toEqual(['Armes de siège'])
    fireEvent.change(screen.getByTestId('research-kind-filter'), { target: { value: '' } })
    fireEvent.change(screen.getByTestId('research-sort'), { target: { value: 'created' } })
    expect(rows()[0]).toBe('Sur la guerre') // le plus récent d'abord
  })

  it('création rapide : le document est rangé dans le dossier affiché', async () => {
    render(<ResearchNav />)
    fireEvent.click(screen.getByTestId('research-folder-2'))
    fireEvent.click(screen.getByTestId('research-new-quote'))
    await waitFor(() =>
      expect(api['create']).toHaveBeenCalledWith({
        kind: 'quote',
        title: 'Nouvelle citation',
        folderId: 2
      })
    )
    await waitFor(() => expect(useResearchStore.getState().selectedId).toBe(1))
    expect(useResearchStore.getState().titleFocusId).toBe(1)
  })

  it('un document glissé sur un dossier y est rangé (et sur « Sans dossier » en sort)', async () => {
    render(<ResearchNav />)
    const data = new Map<string, string>()
    const transfer = {
      types: ['application/x-imagina-research'],
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? '',
      dropEffect: 'none',
      effectAllowed: 'all'
    }
    fireEvent.dragStart(screen.getByTestId('research-row-4'), { dataTransfer: transfer })
    fireEvent.dragOver(screen.getByTestId('research-folder-2'), { dataTransfer: transfer })
    fireEvent.drop(screen.getByTestId('research-folder-2'), { dataTransfer: transfer })
    await waitFor(() => expect(api['update']).toHaveBeenCalledWith(4, { folderId: 2 }))
    fireEvent.drop(screen.getByTestId('research-folder-none'), { dataTransfer: transfer })
    await waitFor(() => expect(api['update']).toHaveBeenCalledWith(4, { folderId: null }))
    // « Tous » n'est pas une destination.
    api['update']!.mockClear()
    fireEvent.drop(screen.getByTestId('research-folder-all'), { dataTransfer: transfer })
    expect(api['update']).not.toHaveBeenCalled()
  })

  it('la touche Suppr met le document à la corbeille', async () => {
    render(<ResearchNav />)
    fireEvent.keyDown(screen.getByTestId('research-row-3'), { key: 'Delete' })
    await waitFor(() => expect(api['trash']).toHaveBeenCalledWith(3))
  })

  it('suppression définitive : confirmation obligatoire', async () => {
    seed({ trashOpen: true })
    render(<ResearchNav />)
    fireEvent.click(screen.getByTestId('research-purge-5'))
    expect(api['purge']).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('confirm-ok'))
    await waitFor(() => expect(api['purge']).toHaveBeenCalledWith(5))
  })

  it('annuler la confirmation ne supprime rien', () => {
    seed({ trashOpen: true })
    render(<ResearchNav />)
    fireEvent.click(screen.getByTestId('research-purge-5'))
    fireEvent.click(screen.getByText('Annuler'))
    expect(api['purge']).not.toHaveBeenCalled()
    expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument()
  })

  it('restaurer un document', async () => {
    seed({ trashOpen: true })
    render(<ResearchNav />)
    fireEvent.click(screen.getByTestId('research-restore-5'))
    await waitFor(() => expect(api['restore']).toHaveBeenCalledWith(5))
  })

  it("ouvre la boîte de dialogue d'import", async () => {
    render(<ResearchNav />)
    fireEvent.click(screen.getByTestId('research-import'))
    await waitFor(() => expect(api['chooseFiles']).toHaveBeenCalledWith(null))
  })

  it('un fichier déposé est envoyé avec son nom et son contenu', async () => {
    render(<ResearchNav />)
    const file = new File(['bonjour'], 'carte.txt', { type: 'text/plain' })
    const transfer = { types: ['Files'], files: [file], dropEffect: 'none' }
    fireEvent.drop(screen.getByTestId('research-nav'), { dataTransfer: transfer })
    await waitFor(() => expect(api['importFiles']).toHaveBeenCalledTimes(1))
    const [files, folder] = api['importFiles']!.mock.calls[0] as [
      Array<{ name: string; data: Uint8Array }>,
      number | null
    ]
    expect(files[0]!.name).toBe('carte.txt')
    expect(new TextDecoder().decode(files[0]!.data)).toBe('bonjour')
    expect(folder).toBeNull()
    await waitFor(() =>
      expect(useResearchStore.getState().importReport).toEqual({ imported: 1, failed: 0 })
    )
  })

  it("un fichier vide ou trop gros n'est pas envoyé, et compté comme échec", async () => {
    render(<ResearchNav />)
    const empty = new File([], 'vide.txt')
    const huge = new File(['x'], 'enorme.bin')
    Object.defineProperty(huge, 'size', { value: 101 * 1024 * 1024 })
    await act(async () => {
      await useResearchStore.getState().importFiles([empty, huge])
    })
    expect(api['importFiles']).not.toHaveBeenCalled()
    expect(useResearchStore.getState().importReport).toEqual({ imported: 0, failed: 2 })
  })

  it("un glisser-déposer interne (sans fichier) n'importe rien", () => {
    render(<ResearchNav />)
    fireEvent.drop(screen.getByTestId('research-nav'), {
      dataTransfer: { types: ['text/plain'], files: [] }
    })
    expect(api['importFiles']).not.toHaveBeenCalled()
  })
})

describe('UrlField', () => {
  it('enregistre une adresse normalisée à la sortie du champ', async () => {
    render(<UrlField itemId={2} value="" />)
    const input = screen.getByTestId('research-url')
    fireEvent.change(input, { target: { value: 'exemple.fr/page' } })
    expect(api['update']).not.toHaveBeenCalled() // pas pendant la frappe
    fireEvent.blur(input)
    await waitFor(() =>
      expect(api['update']).toHaveBeenCalledWith(2, { url: 'https://exemple.fr/page' })
    )
    expect(input).toHaveValue('https://exemple.fr/page')
  })

  it('refuse une adresse invalide, sans rien enregistrer', () => {
    render(<UrlField itemId={2} value="" />)
    const input = screen.getByTestId('research-url')
    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } })
    fireEvent.blur(input)
    expect(screen.getByTestId('research-url-error')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(api['update']).not.toHaveBeenCalled()
    // L'erreur disparaît dès que l'on corrige.
    fireEvent.change(input, { target: { value: 'exemple.fr' } })
    expect(screen.queryByTestId('research-url-error')).not.toBeInTheDocument()
  })

  it('vider le champ retire l’adresse', async () => {
    render(<UrlField itemId={2} value="https://exemple.fr/" />)
    const input = screen.getByTestId('research-url')
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(api['update']).toHaveBeenCalledWith(2, { url: '' }))
  })

  it("n'enregistre pas une adresse inchangée", async () => {
    render(<UrlField itemId={2} value="https://exemple.fr/" />)
    fireEvent.blur(screen.getByTestId('research-url'))
    await Promise.resolve()
    expect(api['update']).not.toHaveBeenCalled()
  })

  it('le bouton « Ouvrir » demande au processus principal (jamais window.open)', () => {
    const open = vi.spyOn(window, 'open')
    render(<UrlField itemId={2} value="https://exemple.fr/" />)
    fireEvent.click(screen.getByTestId('research-open-url'))
    expect(api['openUrl']).toHaveBeenCalledWith(2)
    expect(open).not.toHaveBeenCalled()
  })

  it('désactive « Ouvrir » sans adresse enregistrée', () => {
    render(<UrlField itemId={2} value="" />)
    expect(screen.getByTestId('research-open-url')).toBeDisabled()
  })
})

describe('ItemView', () => {
  it('note : charge le texte et l’enregistre à la sortie du champ', async () => {
    render(<ItemView item={ITEMS[0]!} />)
    const body = await screen.findByTestId('research-body')
    expect(body).toHaveValue('Texte du document 1')
    fireEvent.change(body, { target: { value: '  Nouveau texte \n' } })
    fireEvent.blur(body)
    await waitFor(() =>
      expect(api['update']).toHaveBeenCalledWith(1, { body: '  Nouveau texte \n' })
    )
  })

  it('titre : enregistré tel quel', async () => {
    render(<ItemView item={ITEMS[0]!} />)
    const title = screen.getByTestId('research-title')
    fireEvent.change(title, { target: { value: 'Siège de Château-Gaillard' } })
    fireEvent.blur(title)
    await waitFor(() =>
      expect(api['update']).toHaveBeenCalledWith(1, { title: 'Siège de Château-Gaillard' })
    )
  })

  it('citation : texte, source et adresse', async () => {
    render(<ItemView item={ITEMS[3]!} />)
    expect(await screen.findByTestId('research-body')).toBeInTheDocument()
    expect(screen.getByTestId('research-source')).toHaveValue('Clausewitz')
    expect(screen.getByTestId('research-url')).toBeInTheDocument()
  })

  it('adresse web : champ d’adresse et extrait', async () => {
    render(<ItemView item={ITEMS[1]!} />)
    expect(screen.getByTestId('research-url')).toHaveValue('https://www.exemple.fr/a')
    expect(await screen.findByTestId('research-body')).toBeInTheDocument()
  })

  it('met à la corbeille', async () => {
    render(<ItemView item={ITEMS[0]!} />)
    fireEvent.click(screen.getByTestId('research-trash'))
    await waitFor(() => expect(api['trash']).toHaveBeenCalledWith(1))
  })

  it("« À côté de l'éditeur » ouvre le panneau de référence sur ce document", () => {
    render(<ItemView item={ITEMS[0]!} />)
    fireEvent.click(screen.getByTestId('research-pin'))
    expect(useReferenceStore.getState()).toMatchObject({ open: true, itemId: 1 })
  })

  it('document : erreur de chargement du texte affichée en français, sans plantage', async () => {
    api['get']!.mockResolvedValueOnce({ ok: false, error: { code: 'research-not-found' } })
    render(<ItemView item={ITEMS[0]!} />)
    expect(await screen.findByText("Ce document n'existe plus.")).toBeInTheDocument()
  })

  it('une erreur d’enregistrement est signalée et laisse le texte saisi', async () => {
    api['update']!.mockResolvedValue({ ok: false, error: { code: 'io-error' } })
    render(<ItemView item={ITEMS[0]!} />)
    const body = await screen.findByTestId('research-body')
    fireEvent.change(body, { target: { value: 'à ne pas perdre' } })
    fireEvent.blur(body)
    await waitFor(() => expect(useResearchStore.getState().errorCode).toBe('io-error'))
    expect(body).toHaveValue('à ne pas perdre')
  })
})

describe('LinkedResearch', () => {
  it('liste les documents liés et propose les autres', () => {
    render(<LinkedResearch kind="node" targetId={10} />)
    expect(screen.getAllByTestId('linked-research-row')).toHaveLength(1)
    expect(screen.getByTestId('linked-research-row')).toHaveTextContent('Armes de siège')
    const options = within(screen.getByTestId('linked-research-add')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      'Lier un document…',
      'Article',
      'Carte',
      'Sur la guerre'
    ])
  })

  it('lie, retire, et affiche à côté de l’éditeur', async () => {
    render(<LinkedResearch kind="node" targetId={10} />)
    fireEvent.change(screen.getByTestId('linked-research-add'), { target: { value: '3' } })
    await waitFor(() =>
      expect(api['link']).toHaveBeenCalledWith({ itemId: 3, kind: 'node', targetId: 10 })
    )
    fireEvent.click(screen.getByLabelText(/Retirer le lien avec « Armes de siège »/u))
    await waitFor(() =>
      expect(api['unlink']).toHaveBeenCalledWith({ itemId: 1, kind: 'node', targetId: 10 })
    )
    fireEvent.click(screen.getByTestId('linked-research-pin'))
    expect(useReferenceStore.getState()).toMatchObject({ open: true, itemId: 1 })
  })

  it('une fiche sans document lié affiche un message', () => {
    render(<LinkedResearch kind="entity" targetId={10} />)
    expect(screen.getByText('Aucun document lié.')).toBeInTheDocument()
  })
})

describe('ReferencePanel', () => {
  it('sans document : invite à en choisir un', () => {
    useReferenceStore.setState({ open: true, itemId: null })
    render(<ReferencePanel />)
    expect(screen.getByTestId('reference-empty')).toHaveTextContent('Choisissez un document')
  })

  it('sans aucun document de recherche : renvoie vers la section Recherche', () => {
    seed({ items: [] })
    render(<ReferencePanel />)
    expect(screen.getByTestId('reference-empty')).toHaveTextContent('Aucun document de recherche')
  })

  it('classe d’abord les documents liés à la scène en cours', () => {
    useProjectStore.setState({ selectedNodeId: 10 })
    render(<ReferencePanel />)
    const groups = screen.getByTestId('reference-select').querySelectorAll('optgroup')
    expect(groups[0]).toHaveAttribute('label', 'Liés à cette scène')
    expect(within(groups[0] as HTMLElement).getAllByRole('option')).toHaveLength(1)
    expect(groups[1]).toHaveAttribute('label', 'Autres documents')
    expect(within(groups[1] as HTMLElement).getAllByRole('option')).toHaveLength(3)
  })

  it('affiche le texte d’une note, lecture seule', async () => {
    useReferenceStore.setState({ open: true, itemId: 1 })
    render(<ReferencePanel />)
    expect(await screen.findByTestId('reference-text')).toHaveTextContent('Texte du document 1')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('affiche une citation avec sa source', async () => {
    useReferenceStore.setState({ open: true, itemId: 4 })
    render(<ReferencePanel />)
    expect(await screen.findByTestId('reference-text')).toBeInTheDocument()
    expect(screen.getByTestId('reference-content')).toHaveTextContent('Clausewitz')
  })

  it("changer de document dans la liste l'affiche ; un document mis à la corbeille disparaît", async () => {
    useReferenceStore.setState({ open: true, itemId: 1 })
    render(<ReferencePanel />)
    fireEvent.change(screen.getByTestId('reference-select'), { target: { value: '4' } })
    expect(useReferenceStore.getState().itemId).toBe(4)
    act(() => {
      useResearchStore.setState({
        items: ITEMS.map((i) => (i.id === 4 ? { ...i, trashed: true } : i))
      })
    })
    expect(await screen.findByTestId('reference-empty')).toBeInTheDocument()
  })

  it('se ferme, et ouvre le document dans la Recherche', () => {
    useReferenceStore.setState({ open: true, itemId: 1 })
    render(<ReferencePanel />)
    fireEvent.click(screen.getByTestId('reference-open-research'))
    expect(useResearchStore.getState().selectedId).toBe(1)
    fireEvent.click(screen.getByTestId('reference-close'))
    expect(useReferenceStore.getState().open).toBe(false)
  })
})

describe('ImageViewer', () => {
  const created: string[] = []
  const revoked: string[] = []
  beforeEach(() => {
    created.length = 0
    revoked.length = 0
    let n = 0
    URL.createObjectURL = vi.fn(() => {
      const url = `blob:test/${++n}`
      created.push(url)
      return url
    })
    URL.revokeObjectURL = vi.fn((url: string) => {
      revoked.push(url)
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    )
  })

  const file = {
    kind: 'image' as const,
    mime: 'image/png',
    name: 'a.png',
    data: new Uint8Array([1, 2])
  }

  it("affiche l'image, zoome et libère l'adresse temporaire à la fermeture", () => {
    const { unmount } = render(<ImageViewer file={file} alt="Carte" />)
    const img = screen.getByAltText('Carte')
    expect(img).toHaveAttribute('src', 'blob:test/1')
    Object.defineProperty(img, 'naturalWidth', { value: 400 })
    Object.defineProperty(img, 'naturalHeight', { value: 200 })
    fireEvent.load(img)
    fireEvent.click(screen.getByTestId('image-zoom-actual'))
    expect(screen.getByTestId('image-zoom-value')).toHaveTextContent('100 %')
    expect(img).toHaveStyle({ width: '400px', height: '200px' })
    fireEvent.click(screen.getByTestId('image-zoom-in'))
    expect(screen.getByTestId('image-zoom-value')).toHaveTextContent('150 %')
    fireEvent.click(screen.getByTestId('image-zoom-out'))
    fireEvent.click(screen.getByTestId('image-zoom-out'))
    expect(screen.getByTestId('image-zoom-value')).toHaveTextContent('75 %')
    fireEvent.click(screen.getByTestId('image-zoom-fit'))
    expect(img).not.toHaveStyle({ width: '400px' })
    unmount()
    expect(revoked).toEqual(created)
  })

  it('ne dépasse pas les bornes du zoom', () => {
    render(<ImageViewer file={file} alt="x" />)
    fireEvent.click(screen.getByTestId('image-zoom-actual'))
    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByTestId('image-zoom-in'))
    expect(screen.getByTestId('image-zoom-value')).toHaveTextContent('800 %')
    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByTestId('image-zoom-out'))
    expect(screen.getByTestId('image-zoom-value')).toHaveTextContent('10 %')
  })
})

describe('PreviewView', () => {
  it('texte brut : conservé tel quel (rien n’est interprété)', () => {
    render(
      <PreviewView
        preview={{
          type: 'text',
          text: '<b>gras</b>\n# pas un titre',
          truncated: false,
          markdown: false
        }}
      />
    )
    expect(screen.getByTestId('research-preview')).toHaveTextContent('<b>gras</b>')
    expect(document.querySelector('b')).toBeNull()
    expect(document.querySelector('h1')).toBeNull()
  })

  it('Markdown : rendu ; un lien javascript: n’est jamais un lien', () => {
    render(
      <PreviewView
        preview={{
          type: 'text',
          text: '# Titre\n\n[bon](https://exemple.fr) [mauvais](javascript:alert(1)) <script>x</script>',
          truncated: false,
          markdown: true
        }}
      />
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Titre')
    const links = document.querySelectorAll('a')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', 'https://exemple.fr')
    expect(links[0]).toHaveAttribute('rel', 'noreferrer noopener')
    expect(document.querySelector('script')).toBeNull()
  })

  it('Word : titres, listes, paragraphes vides', () => {
    render(
      <PreviewView
        preview={{
          type: 'docx',
          truncated: true,
          paragraphs: [
            { style: 'h1', text: 'Titre' },
            { style: 'p', text: 'Paragraphe' },
            { style: 'li', text: 'Puce' },
            { style: 'p', text: '' }
          ]
        }}
      />
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Titre')
    expect(screen.getByText('Puce')).toBeInTheDocument()
    expect(screen.getByTestId('preview-truncated')).toBeInTheDocument()
  })

  it('Word sans texte : message', () => {
    render(<PreviewView preview={{ type: 'docx', paragraphs: [], truncated: false }} />)
    expect(screen.getByText(/ne contient pas de texte/u)).toBeInTheDocument()
  })
})

describe('store de la Recherche', () => {
  it("conserve la sélection tant que le document existe, l'oublie sinon", async () => {
    seed({ selectedId: 3 })
    api['load']!.mockResolvedValueOnce(ok(change({ items: ITEMS.filter((i) => i.id !== 3) })))
    await act(async () => {
      await useResearchStore.getState().load()
    })
    expect(useResearchStore.getState().selectedId).toBeNull()
  })

  it('un dossier supprimé ne reste pas sélectionné comme filtre', async () => {
    seed({ folderFilter: 2 })
    api['deleteFolder']!.mockResolvedValueOnce(ok(change({ folders: [FOLDERS[0]!] })))
    await act(async () => {
      await useResearchStore.getState().deleteFolder(2)
    })
    expect(useResearchStore.getState().folderFilter).toBe('all')
  })

  it("une erreur est conservée sous forme de code, l'état n'est pas modifié", async () => {
    api['trash']!.mockResolvedValueOnce({ ok: false, error: { code: 'research-not-found' } })
    await act(async () => {
      await useResearchStore.getState().trashItem(3)
    })
    expect(useResearchStore.getState().errorCode).toBe('research-not-found')
    expect(useResearchStore.getState().items).toHaveLength(ITEMS.length)
  })

  it('un document ouvert depuis ailleurs efface les filtres et ouvre la section', () => {
    seed({ query: 'xyz', folderFilter: 2, kindFilter: ['pdf'], tagFilter: 4 })
    useResearchStore.getState().openItem(1)
    expect(useResearchStore.getState()).toMatchObject({
      selectedId: 1,
      query: '',
      folderFilter: 'all',
      kindFilter: [],
      tagFilter: null
    })
  })

  it('ouvrir un document supprimé signale une erreur', () => {
    useResearchStore.getState().openItem(99)
    expect(useResearchStore.getState().errorCode).toBe('research-not-found')
  })

  it('un import refusé pendant un autre import est ignoré', async () => {
    seed({ importing: true })
    await act(async () => {
      await useResearchStore.getState().importFiles([new File(['x'], 'a.txt')])
      await useResearchStore.getState().chooseFiles()
    })
    expect(api['importFiles']).not.toHaveBeenCalled()
    expect(api['chooseFiles']).not.toHaveBeenCalled()
  })
})
