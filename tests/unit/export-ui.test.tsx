import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_OPTIONS, optionsToTemplate, type ExportTemplate } from '@shared/export'
import { ExportNav } from '@renderer/features/export/ExportNav'
import { ExportStage } from '@renderer/features/export/ExportStage'
import { activeTemplate, useExportStore } from '@renderer/store/export-store'
import { useProjectStore } from '@renderer/store/project-store'
import { makeNode } from './fixtures'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

let api: Record<string, Mock>
const PREVIEW = { html: '<p>aperçu</p>', words: 1234, scenes: 3, truncated: false }

function install(extra: Partial<Record<string, Mock>> = {}): void {
  api = {
    preview: vi.fn(async () => ok(PREVIEW)),
    run: vi.fn(async () => ok({ path: '/tmp/x.pdf', words: 1234, scenes: 3, bytes: 20480 })),
    templates: vi.fn(async () => ok([] as ExportTemplate[])),
    saveTemplate: vi.fn(async (name: string) =>
      ok([{ id: 'user:1', name, builtin: false, options: optionsToTemplate(DEFAULT_OPTIONS) }])
    ),
    deleteTemplate: vi.fn(async () => ok([] as ExportTemplate[])),
    cover: vi.fn(async () => ok(null)),
    pickCover: vi.fn(async () => ok({ dataUrl: 'data:image/png;base64,AAAA', bytes: 4 })),
    removeCover: vi.fn(async () => ok(null)),
    archive: vi.fn(async () => ok({ path: '/tmp/a.zip', files: 12, bytes: 4096 })),
    reveal: vi.fn(async () => ok(true)),
    ...extra
  }
  window.imagina = { export: api } as unknown as typeof window.imagina
}

beforeEach(() => {
  install()
  useExportStore.getState().reset()
  useExportStore.setState({ options: DEFAULT_OPTIONS })
  useProjectStore.setState({
    project: { path: '/p', meta: {}, recovery: { kind: 'none' } } as never,
    statuses: [
      { id: 1, name: 'Premier jet', color: '#d19a3f', position: 0 },
      { id: 2, name: 'Terminé', color: '#7a9e6b', position: 1 }
    ],
    nodes: [
      makeNode(1, 'chapter', null, 0, { title: 'Chapitre 1', wordCount: 30 }),
      makeNode(2, 'scene', 1, 0, { title: 'Scène A', wordCount: 10 }),
      makeNode(3, 'scene', 1, 1, { title: 'Scène B', wordCount: 20 })
    ],
    selectedNodeId: 3
  })
})

afterEach(() => {
  useExportStore.getState().reset()
})

describe('Export : écran principal', () => {
  it('charge modèles et couverture, puis un aperçu (avec le décompte) avec les réglages courants', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    expect(api['templates']).toHaveBeenCalledTimes(1)
    expect(api['preview']).toHaveBeenCalled()
    expect(api['preview']!.mock.calls[0]![0]).toMatchObject({
      format: 'pdf',
      mode: 'final',
      scope: { kind: 'all' }
    })
    expect(screen.getByTestId('export-count')).toHaveTextContent('1 234 mots · 3 scènes')
    const frame = screen.getByTestId('export-frame')
    expect(frame.getAttribute('sandbox')).toBe('') // aucun droit pour le document d'aperçu
    expect(frame.getAttribute('srcdoc')).toBe('<p>aperçu</p>')
  })

  it('le mode brouillon montre les options de relecture, le final les cache', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    expect(screen.queryByTestId('opt-synopsis')).toBeNull()
    fireEvent.click(screen.getByTestId('mode-draft'))
    expect(screen.getByTestId('opt-synopsis')).toBeInTheDocument()
    expect(screen.getByTestId('opt-watermark')).toBeInTheDocument()
    expect(screen.queryByTestId('opt-fontSize')).toBeNull() // mise en forme simple et fixe
    fireEvent.click(screen.getByTestId('opt-notes'))
    expect(useExportStore.getState().options.content.notes).toBe(true)
    fireEvent.click(screen.getByTestId('mode-final'))
    expect(screen.queryByTestId('opt-synopsis')).toBeNull()
    expect(screen.getByTestId('opt-fontSize')).toBeInTheDocument()
  })

  it('ne propose que les réglages utiles au format et retire la couverture d’un format texte', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    expect(screen.getByTestId('opt-pageSize')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('format-epub'))
    expect(screen.queryByTestId('opt-pageSize')).toBeNull()
    expect(screen.getByTestId('cover-pick')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('format-txt'))
    expect(screen.queryByTestId('cover-pick')).toBeNull()
    expect(screen.queryByTestId('opt-fontSize')).toBeNull()
    expect(screen.getByTestId('opt-sceneSeparator')).toBeInTheDocument()
  })

  it('un changement de réglage relance l’aperçu une seule fois après la pause de frappe', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    const before = api['preview']!.mock.calls.length
    fireEvent.change(screen.getByTestId('opt-fontSize'), { target: { value: '14' } })
    fireEvent.change(screen.getByTestId('opt-fontSize'), { target: { value: '15' } })
    await waitFor(() => expect(api['preview']!.mock.calls.length).toBe(before + 1))
    expect(api['preview']!.mock.calls.at(-1)![0].style.fontSize).toBe(15)
  })

  it('une réponse d’aperçu en retard ne remplace pas la plus récente', async () => {
    let release: (v: unknown) => void = () => undefined
    const slow = new Promise((resolve) => (release = resolve))
    install({
      preview: vi
        .fn()
        .mockImplementationOnce(async () => {
          await slow
          return ok({ ...PREVIEW, scenes: 99 })
        })
        .mockImplementation(async () => ok({ ...PREVIEW, scenes: 7 }))
    })
    const first = useExportStore.getState().refreshPreview()
    await useExportStore.getState().refreshPreview()
    release(null)
    await first
    expect(useExportStore.getState().preview?.scenes).toBe(7)
  })

  it('exporter appelle l’API avec les options, affiche le bilan et permet d’afficher le fichier', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    fireEvent.click(screen.getByTestId('export-run'))
    await screen.findByTestId('export-done')
    expect(api['run']).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('export-done')).toHaveTextContent('3 scènes, 1 234 mots (20 Ko)')
    fireEvent.click(screen.getByText('Afficher dans le dossier'))
    expect(api['reveal']).toHaveBeenCalled()
  })

  it('une annulation de la boîte de dialogue n’affiche rien ; une erreur est dite en français', async () => {
    install({ run: vi.fn(async () => ok(null)) })
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    fireEvent.click(screen.getByTestId('export-run'))
    await waitFor(() => expect(useExportStore.getState().busy).toBeNull())
    expect(screen.queryByTestId('export-done')).toBeNull()

    install({ run: vi.fn(async () => ({ ok: false as const, error: { code: 'export-failed' } })) })
    fireEvent.click(screen.getByTestId('export-run'))
    expect(await screen.findByTestId('export-error')).toHaveTextContent("L'export a échoué")
  })

  it('rien à exporter : message clair et bouton désactivé', async () => {
    install({ preview: vi.fn(async () => ok({ html: '', words: 0, scenes: 0, truncated: false })) })
    render(<ExportStage />)
    await screen.findByTestId('export-empty')
    expect(screen.getByTestId('export-run')).toBeDisabled()
  })

  it('périmètre : sélection d’une scène, filtre par statut, élément du Cartable', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    fireEvent.click(screen.getByTestId('scope-selection'))
    expect(useExportStore.getState().options.scope).toEqual({ kind: 'nodes', ids: [2, 3] })
    fireEvent.click(screen.getByTestId('scope-node-2')) // décoche la scène A
    expect(useExportStore.getState().options.scope).toEqual({ kind: 'nodes', ids: [3] })
    expect((screen.getByTestId('scope-node-1') as HTMLInputElement).indeterminate).toBe(true)
    fireEvent.click(screen.getByTestId('scope-current')) // l'élément ouvert : Scène B
    expect(useExportStore.getState().options.scope).toEqual({ kind: 'nodes', ids: [3] })
    fireEvent.click(screen.getByTestId('scope-status-2'))
    expect(useExportStore.getState().options.statusIds).toEqual([2])
    fireEvent.click(screen.getByTestId('scope-status-2'))
    expect(useExportStore.getState().options.statusIds).toBeNull() // aucun statut = tous
    fireEvent.click(screen.getByTestId('scope-all'))
    expect(useExportStore.getState().options.scope).toEqual({ kind: 'all' })
  })

  it('couverture : choisir l’active, la retirer la désactive', async () => {
    render(<ExportStage />)
    await screen.findByTestId('export-frame')
    fireEvent.click(screen.getByTestId('cover-pick'))
    await screen.findByTestId('cover-image')
    expect(useExportStore.getState().options.content.cover).toBe(true)
    fireEvent.click(screen.getByTestId('cover-remove'))
    await waitFor(() => expect(useExportStore.getState().cover).toBeNull())
    expect(useExportStore.getState().options.content.cover).toBe(false)
  })
})

describe('Export : modèles et archive', () => {
  it('applique un modèle intégré sans toucher au périmètre, et le reconnaît tant que rien ne change', async () => {
    useExportStore.setState({
      options: { ...DEFAULT_OPTIONS, scope: { kind: 'nodes', ids: [2] }, statusIds: [1] }
    })
    render(<ExportNav />)
    fireEvent.click(screen.getByTestId('template-builtin:ebook'))
    const { options, templates } = useExportStore.getState()
    expect(options.format).toBe('epub')
    expect(options.content).toMatchObject({ toc: true, cover: true })
    expect(options.scope).toEqual({ kind: 'nodes', ids: [2] })
    expect(options.statusIds).toEqual([1])
    expect(activeTemplate(options, templates)?.id).toBe('builtin:ebook')
    expect(screen.getByTestId('template-builtin:ebook')).toHaveAttribute('aria-current', 'true')
    act(() => useExportStore.getState().patchStyle({ fontSize: 17 }))
    expect(activeTemplate(useExportStore.getState().options, templates)).toBeNull()
  })

  it('enregistre les réglages comme modèle, puis le supprime après confirmation', async () => {
    render(<ExportNav />)
    fireEvent.click(screen.getByTestId('template-new'))
    expect(screen.getByTestId('template-save')).toBeDisabled()
    fireEvent.change(screen.getByTestId('template-name'), { target: { value: '  Mon   livre ' } })
    fireEvent.click(screen.getByTestId('template-save'))
    await screen.findByTestId('template-user:1')
    expect(api['saveTemplate']!.mock.calls[0]![0]).toBe('Mon   livre'.replace(/\s+/gu, ' ')) // espaces normalisés côté interface
    expect(api['saveTemplate']!.mock.calls[0]![1]).not.toHaveProperty('scope')
    fireEvent.click(screen.getByTestId('template-delete-user:1'))
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(api['deleteTemplate']).toHaveBeenCalledWith('user:1'))
    await waitFor(() => expect(screen.queryByTestId('template-user:1')).toBeNull())
  })

  it('prévient quand un nom de modèle existe déjà', async () => {
    useExportStore.setState({
      templates: [
        {
          id: 'user:1',
          name: 'Mon livre',
          builtin: false,
          options: optionsToTemplate(DEFAULT_OPTIONS)
        }
      ]
    })
    render(<ExportNav />)
    fireEvent.click(screen.getByTestId('template-new'))
    fireEvent.change(screen.getByTestId('template-name'), { target: { value: 'MON livre' } })
    expect(screen.getByTestId('template-replace')).toBeInTheDocument()
  })

  it('l’archive complète appelle l’API et dit combien de fichiers elle contient', async () => {
    render(
      <>
        <ExportNav />
        <ExportStage />
      </>
    )
    fireEvent.click(screen.getByTestId('export-archive'))
    await screen.findByTestId('archive-done')
    expect(screen.getByTestId('archive-done')).toHaveTextContent('12 fichiers (4 Ko)')
  })
})

describe('Export : réglages mémorisés', () => {
  it('ne mémorise jamais le périmètre, et relit sans erreur un stockage abîmé', async () => {
    useExportStore.getState().setScope({ kind: 'nodes', ids: [5] })
    useExportStore.getState().setFormat('epub')
    const raw = localStorage.getItem('imagina.export') ?? ''
    expect(raw).toContain('epub')
    expect(raw).not.toContain('"ids"')
    localStorage.setItem(
      'imagina.export',
      '{"state":{"options":{"format":"zip","style":{"fontSize":"gros"}}},"version":1}'
    )
    await useExportStore.persist.rehydrate()
    const { options } = useExportStore.getState()
    expect(options.format).toBe('pdf')
    expect(options.style.fontSize).toBe(12)
    expect(options.scope).toEqual({ kind: 'all' })
  })
})
