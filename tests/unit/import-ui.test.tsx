import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ImportOptions, ImportPreview } from '@shared/import'
import { ImportDialog } from '@renderer/features/import/ImportDialog'
import { HomeScreen } from '@renderer/features/home/HomeScreen'
import { useImportStore } from '@renderer/store/import-store'
import { useProjectStore } from '@renderer/store/project-store'
import { makeNode } from './fixtures'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

const OPTIONS: ImportOptions = {
  chapterLevel: 1,
  splitOnBreaks: true,
  splitOnSubheadings: false,
  detectTitles: false,
  typography: false
}

function previewOf(options: ImportOptions, overrides: Partial<ImportPreview> = {}): ImportPreview {
  return {
    token: 'abcdef12-0000',
    fileName: 'roman.docx',
    format: 'docx',
    options,
    levels: [{ level: 1, count: 2, sample: 'Le départ' }],
    sceneLevel: 2,
    hasBreaks: true,
    hasDetectableTitles: false,
    nodes: [
      { key: 0, depth: 0, kind: 'chapter', title: 'Le départ', words: 0, excerpt: '' },
      {
        key: 1,
        depth: 1,
        kind: 'scene',
        title: 'Scène 1',
        words: 120,
        excerpt: 'Il pleuvait ce matin-là.'
      },
      { key: 2, depth: 1, kind: 'scene', title: 'Scène 2', words: 80, excerpt: 'Elle partit.' },
      { key: 3, depth: 0, kind: 'chapter', title: 'Le retour', words: 0, excerpt: '' },
      { key: 4, depth: 1, kind: 'scene', title: 'Scène 1', words: 50, excerpt: 'Fin.' }
    ],
    totals: { parts: 0, chapters: 2, scenes: 3, words: 250 },
    warnings: { images: 0, footnotes: 0, tables: 0, encoding: null },
    ...overrides
  }
}

let api: Record<string, Mock>

function install(extra: Partial<Record<string, Mock>> = {}): void {
  api = {
    choose: vi.fn(async () => ok(previewOf(OPTIONS))),
    preview: vi.fn(async (_token: string, options: ImportOptions) => ok(previewOf(options))),
    apply: vi.fn(async () =>
      ok({
        change: {
          nodes: [makeNode(1, 'chapter', null, 0)],
          projectWordCount: 250,
          focusId: 1,
          contentChanged: false
        },
        result: { parts: 0, chapters: 2, scenes: 3, words: 250 }
      })
    ),
    cancel: vi.fn(async () => ok(null)),
    ...extra
  }
  window.imagina = {
    import: api,
    projects: { listRecent: vi.fn(async () => []) }
  } as unknown as typeof window.imagina
}

beforeEach(() => {
  install()
  useImportStore.setState({
    choosing: false,
    preview: null,
    options: null,
    excluded: [],
    parentId: null,
    working: false,
    loading: false,
    errorCode: null,
    result: null
  })
  useProjectStore.setState({
    project: { path: '/p', meta: {}, recovery: { kind: 'none' } } as never,
    nodes: [makeNode(10, 'part', null, 0, { title: 'Livre I' })]
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Import : boîte de dialogue', () => {
  it('ne montre rien tant qu’aucun fichier n’est choisi, puis l’aperçu et les totaux', async () => {
    render(<ImportDialog />)
    expect(screen.queryByTestId('import-dialog')).toBeNull()
    await useImportStore.getState().start()
    expect(await screen.findByTestId('import-dialog')).toBeInTheDocument()
    expect(screen.getByTestId('import-file')).toHaveTextContent('roman.docx')
    expect(screen.getAllByTestId('import-row')).toHaveLength(5)
    expect(screen.getByTestId('import-totals')).toHaveTextContent(
      '2 chapitres · 3 scènes · 250 mots'
    )
  })

  it('une annulation de la boîte native ne montre rien', async () => {
    install({ choose: vi.fn(async () => ok(null)) })
    render(<ImportDialog />)
    await useImportStore.getState().start()
    expect(screen.queryByTestId('import-dialog')).toBeNull()
  })

  it('écarter un chapitre retire ses scènes du total et les grise', async () => {
    render(<ImportDialog />)
    await useImportStore.getState().start()
    const rows = await screen.findAllByTestId('import-row')
    fireEvent.click(within(rows[0]!).getByRole('checkbox'))
    expect(screen.getByTestId('import-totals')).toHaveTextContent('1 chapitre · 1 scène · 50 mots')
    const boxes = screen.getAllByRole('checkbox')
    // Les scènes emportées par leur chapitre ne se rétablissent pas seules.
    expect(within(rows[1]!).getByRole('checkbox')).toBeDisabled()
    expect(boxes.length).toBeGreaterThan(5)
  })

  it('changer un réglage redemande l’aperçu et remet les éléments écartés à zéro', async () => {
    render(<ImportDialog />)
    await useImportStore.getState().start()
    const rows = await screen.findAllByTestId('import-row')
    fireEvent.click(within(rows[0]!).getByRole('checkbox'))
    fireEvent.click(screen.getByTestId('import-typography'))
    await waitFor(() => expect(api['preview']).toHaveBeenCalled())
    expect(api['preview']!.mock.calls[0]![0]).toBe('abcdef12-0000')
    expect(api['preview']!.mock.calls[0]![1]).toMatchObject({ typography: true, chapterLevel: 1 })
    await waitFor(() => expect(useImportStore.getState().excluded).toEqual([]))
  })

  it('n’affiche les réglages utiles que s’ils ont un effet', async () => {
    install({
      choose: vi.fn(async () =>
        ok(previewOf(OPTIONS, { hasBreaks: false, sceneLevel: null, hasDetectableTitles: false }))
      )
    })
    render(<ImportDialog />)
    await useImportStore.getState().start()
    await screen.findByTestId('import-dialog')
    expect(screen.queryByTestId('import-breaks')).toBeNull()
    expect(screen.queryByTestId('import-subheadings')).toBeNull()
    expect(screen.queryByTestId('import-detect')).toBeNull()
    expect(screen.getByTestId('import-typography')).toBeInTheDocument()
  })

  it('propose les parties existantes comme destination, et la transmet', async () => {
    render(<ImportDialog />)
    await useImportStore.getState().start()
    fireEvent.change(await screen.findByTestId('import-parent'), { target: { value: '10' } })
    fireEvent.click(screen.getByTestId('import-apply'))
    await waitFor(() => expect(api['apply']).toHaveBeenCalled())
    expect(api['apply']!.mock.calls[0]![0]).toMatchObject({
      token: 'abcdef12-0000',
      parentId: 10,
      excluded: [],
      options: OPTIONS
    })
  })

  it('l’import réussi met à jour le plan et ferme la boîte', async () => {
    render(<ImportDialog />)
    await useImportStore.getState().start()
    fireEvent.click(await screen.findByTestId('import-apply'))
    await waitFor(() => expect(screen.queryByTestId('import-dialog')).toBeNull())
    expect(useProjectStore.getState().projectWordCount).toBe(250)
    expect(useProjectStore.getState().noticeKey).toBe('notices.imported')
  })

  it('un échec d’import garde la boîte ouverte avec le message', async () => {
    install({
      apply: vi.fn(async () => ({ ok: false as const, error: { code: 'io-error' as const } }))
    })
    render(<ImportDialog />)
    await useImportStore.getState().start()
    fireEvent.click(await screen.findByTestId('import-apply'))
    expect(await screen.findByTestId('import-error')).toHaveTextContent(
      "Impossible d'accéder au disque"
    )
    expect(screen.getByTestId('import-dialog')).toBeInTheDocument()
    expect(screen.getByTestId('import-apply')).toBeEnabled()
  })

  it('Échap et « Annuler » abandonnent l’import en attente', async () => {
    render(<ImportDialog />)
    await useImportStore.getState().start()
    fireEvent.keyDown(await screen.findByTestId('import-dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('import-dialog')).toBeNull())
    expect(api['cancel']).toHaveBeenCalledWith('abcdef12-0000')
  })

  it('affiche les avertissements (images, notes, encodage)', async () => {
    install({
      choose: vi.fn(async () =>
        ok(
          previewOf(OPTIONS, {
            warnings: { images: 2, footnotes: 1, tables: 0, encoding: 'Windows-1252' }
          })
        )
      )
    })
    render(<ImportDialog />)
    await useImportStore.getState().start()
    const warnings = await screen.findByTestId('import-warnings')
    expect(warnings).toHaveTextContent('2 image(s) ignorée(s)')
    expect(warnings).toHaveTextContent('1 note(s) de bas de page')
    expect(warnings).toHaveTextContent('Windows-1252')
  })

  it('une réponse d’aperçu tardive est ignorée', async () => {
    let release: (() => void) | undefined
    const slow = vi.fn(
      (_token: string, options: ImportOptions) =>
        new Promise((resolve) => {
          release = () => resolve(ok(previewOf(options, { fileName: 'tardif.docx' })))
        })
    )
    install({ preview: slow })
    render(<ImportDialog />)
    await useImportStore.getState().start()
    await screen.findByTestId('import-dialog')
    void useImportStore.getState().setOptions({ typography: true })
    // L'utilisateur ferme avant la réponse : elle ne doit pas rouvrir la boîte.
    await useImportStore.getState().close()
    release?.()
    await new Promise((r) => setTimeout(r, 10))
    expect(screen.queryByTestId('import-dialog')).toBeNull()
  })
})

describe('Accueil : restaurer une archive', () => {
  it('le bouton lance la restauration', async () => {
    const restoreArchive = vi.fn(async () => ok(null))
    window.imagina = {
      projects: { listRecent: vi.fn(async () => []), restoreArchive },
      import: api
    } as unknown as typeof window.imagina
    useProjectStore.setState({ project: null, nodes: [] })
    render(<HomeScreen />)
    fireEvent.click(screen.getByTestId('restore-archive'))
    await waitFor(() => expect(restoreArchive).toHaveBeenCalledTimes(1))
  })
})
