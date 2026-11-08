import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import '@renderer/i18n'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { ContextMenu, type MenuItem } from '@renderer/components/ContextMenu'
import { OutlineTree } from '@renderer/features/cartable/OutlineTree'
import { TrashPanel } from '@renderer/features/cartable/TrashPanel'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { makeNode } from './fixtures'

describe('ContextMenu : focus', () => {
  it('ne reprend pas le focus donné ailleurs par l’action choisie (renommer)', () => {
    const origin = document.createElement('button')
    document.body.append(origin)
    origin.focus()
    const field = document.createElement('input')
    document.body.append(field)
    const { unmount } = render(
      <ContextMenu
        x={0}
        y={0}
        label="Actions"
        items={[{ id: 'a', label: 'Renommer', onSelect: () => field.focus() }]}
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByText('Renommer'))
    expect(field).toHaveFocus()
    unmount()
    expect(field).toHaveFocus() // le menu fermé ne le lui retire pas
    origin.remove()
    field.remove()
  })

  it('rend le focus à l’élément d’origine quand rien d’autre n’a pris le focus', () => {
    const origin = document.createElement('button')
    document.body.append(origin)
    origin.focus()
    const { unmount } = render(
      <ContextMenu
        x={0}
        y={0}
        label="Actions"
        items={[{ id: 'a', label: 'Un', onSelect: vi.fn() }]}
        onClose={vi.fn()}
      />
    )
    expect(origin).not.toHaveFocus()
    unmount()
    expect(origin).toHaveFocus()
    origin.remove()
  })
})

describe('ContextMenu', () => {
  it('se parcourt aux flèches, active un élément et se ferme', () => {
    const onClose = vi.fn()
    const first = vi.fn()
    const second = vi.fn()
    const items: MenuItem[] = [
      { id: 'a', label: 'Premier', onSelect: first },
      { id: 'b', label: 'Désactivé', onSelect: vi.fn(), disabled: true },
      { id: 'c', label: 'Troisième', onSelect: second, separatorBefore: true }
    ]
    render(<ContextMenu x={10} y={10} label="Actions" items={items} onClose={onClose} />)
    const menu = screen.getByRole('menu', { name: 'Actions' })
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3)
    // Le premier élément actif reçoit le focus ; le désactivé est sauté.
    expect(screen.getByText('Premier').closest('button')).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByText('Troisième').closest('button')).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByText('Premier').closest('button')).toHaveFocus()
    fireEvent.click(screen.getByText('Troisième'))
    expect(second).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalled()
    expect(first).not.toHaveBeenCalled()
  })

  it('se ferme avec Échap et par un clic à l’extérieur ; rend les choix exclusifs accessibles', () => {
    const onClose = vi.fn()
    render(
      <ContextMenu
        x={0}
        y={0}
        label="Statut"
        items={[
          { id: 's1', label: 'Idée', onSelect: vi.fn(), checked: true, color: '#111111' },
          { id: 's2', label: 'Plan', onSelect: vi.fn(), checked: false, color: '#222222' }
        ]}
        onClose={onClose}
      />
    )
    expect(screen.getByRole('menuitemradio', { name: 'Idée' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.mouseDown(document.body)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('ConfirmDialog', () => {
  it('met le focus sur « Annuler » et n’exécute rien sans confirmation', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <ConfirmDialog
        danger
        title="Supprimer ?"
        text="Irréversible."
        confirmLabel="Supprimer"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    )
    expect(screen.getByRole('alertdialog', { name: 'Supprimer ?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('confirm-ok'))
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})

function installProject(): void {
  useProjectStore.setState({
    nodes: [
      makeNode(1, 'chapter', null, 0, { title: 'Arrivée', wordCount: 0 }),
      makeNode(2, 'scene', 1, 0, { title: 'Le port', wordCount: 120, statusId: 1 }),
      makeNode(3, 'scene', 1, 1, { title: 'La forêt', wordCount: 30 })
    ],
    statuses: [{ id: 1, name: 'Premier jet', color: '#d19a3f', position: 0 }],
    tags: [],
    selectedNodeId: null,
    errorCode: null
  })
  useCartableStore.getState().resetForProject()
}

describe('arborescence', () => {
  beforeEach(installProject)

  it('affiche la hiérarchie, les totaux par chapitre et la pastille de statut', () => {
    render(<OutlineTree />)
    const items = screen.getAllByRole('treeitem')
    expect(items.map((li) => li.getAttribute('aria-level'))).toEqual(['1', '2', '2'])
    // Le chapitre totalise ses scènes.
    expect(within(items[0]!).getByText('150')).toBeInTheDocument()
    expect(screen.getByTestId('tree-status-2')).toBeInTheDocument()
    expect(screen.queryByTestId('tree-status-3')).not.toBeInTheDocument()
  })

  it('sélectionne au clic, replie un chapitre et navigue au clavier', () => {
    render(<OutlineTree />)
    fireEvent.click(screen.getByText('Le port'))
    expect(useProjectStore.getState().selectedNodeId).toBe(2)
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'ArrowDown' })
    expect(useProjectStore.getState().selectedNodeId).toBe(3)
    // Flèche gauche sur une scène : on remonte au chapitre parent.
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'ArrowLeft' })
    expect(useProjectStore.getState().selectedNodeId).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Replier' }))
    expect(screen.getAllByRole('treeitem')).toHaveLength(1)
    expect(screen.getByRole('treeitem')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Déplier' }))
    expect(screen.getAllByRole('treeitem')).toHaveLength(3)
  })

  it('renomme sur place : Entrée valide, Échap annule', async () => {
    const rename = vi.fn().mockResolvedValue({
      ok: true,
      data: makeNode(2, 'scene', 1, 0, { title: 'Quai' })
    })
    vi.stubGlobal('imagina', { nodes: { rename } })
    useProjectStore.setState({ selectedNodeId: 2 })
    render(<OutlineTree />)
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'F2' })
    const input = screen.getByTestId('outline-rename')
    fireEvent.change(input, { target: { value: 'Quai' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(rename).toHaveBeenCalledWith(2, 'Quai'))
    expect(useCartableStore.getState().renamingId).toBeNull()

    rename.mockClear()
    act(() => useCartableStore.getState().startRename(3))
    const second = screen.getByTestId('outline-rename')
    fireEvent.change(second, { target: { value: 'Autre' } })
    fireEvent.keyDown(second, { key: 'Escape' })
    expect(rename).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('Suppr met à la corbeille l’élément sélectionné', async () => {
    const trash = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        nodes: [
          makeNode(1, 'chapter', null, 0),
          makeNode(2, 'scene', 1, 0),
          makeNode(3, 'scene', 1, 1, { trashed: true })
        ],
        projectWordCount: 0,
        focusId: null,
        contentChanged: false
      }
    })
    vi.stubGlobal('imagina', { nodes: { trash } })
    useProjectStore.setState({ selectedNodeId: 3 })
    render(<OutlineTree />)
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Delete' })
    await waitFor(() => expect(trash).toHaveBeenCalledWith(3))
    // La sélection passe au voisin au lieu de rester sur un élément supprimé.
    await waitFor(() => expect(useProjectStore.getState().selectedNodeId).toBe(2))
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
    vi.unstubAllGlobals()
  })

  it('ouvre le menu contextuel et propose les actions du plan', () => {
    render(<OutlineTree />)
    fireEvent.contextMenu(screen.getByText('Le port'))
    const menu = screen.getByRole('menu')
    for (const label of [
      'Renommer',
      'Dupliquer',
      'Fusionner avec le suivant',
      'Mettre à la corbeille'
    ]) {
      expect(within(menu).getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
    // Premier de sa série : on ne peut pas monter ; le statut courant est coché.
    expect(within(menu).getByRole('menuitem', { name: 'Monter' })).toBeDisabled()
    expect(within(menu).getByRole('menuitemradio', { name: 'Premier jet' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
  })
})

describe('corbeille', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ne s’affiche que s’il y a quelque chose à restaurer', () => {
    installProject()
    const { container } = render(<TrashPanel />)
    expect(container).toBeEmptyDOMElement()
  })

  it('liste les racines supprimées, restaure, et exige une confirmation pour supprimer', async () => {
    const restore = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        nodes: [
          makeNode(1, 'chapter', null, 0, { title: 'Ancien chapitre' }),
          makeNode(2, 'scene', 1, 0, { title: 'Scène liée' }),
          makeNode(3, 'scene', null, 1, { title: 'Scène seule', trashed: true })
        ],
        projectWordCount: 0,
        focusId: 1,
        contentChanged: false
      }
    })
    const purge = vi.fn().mockResolvedValue({
      ok: true,
      data: { nodes: [], projectWordCount: 0, focusId: null, contentChanged: false }
    })
    vi.stubGlobal('imagina', { nodes: { restore, purge } })
    useProjectStore.setState({
      nodes: [
        makeNode(1, 'chapter', null, 0, { title: 'Ancien chapitre', trashed: true }),
        makeNode(2, 'scene', 1, 0, { title: 'Scène liée', trashed: true }),
        makeNode(3, 'scene', null, 1, { title: 'Scène seule', trashed: true })
      ]
    })
    useCartableStore.setState({ trashOpen: true })
    render(<TrashPanel />)
    // Seules les racines sont listées ; le chapitre indique ce qu'il contient.
    expect(screen.getByTestId('trash-item-1')).toHaveTextContent('1 élément')
    expect(screen.queryByTestId('trash-item-2')).not.toBeInTheDocument()
    expect(screen.getByTestId('trash-item-3')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('trash-restore-1'))
    await waitFor(() => expect(restore).toHaveBeenCalledWith(1))

    fireEvent.click(screen.getByTestId('trash-purge-3'))
    expect(purge).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByTestId('confirm-dialog')).getByRole('button', { name: 'Annuler' })
    )
    expect(purge).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('trash-purge-3'))
    fireEvent.click(screen.getByTestId('confirm-ok'))
    await waitFor(() => expect(purge).toHaveBeenCalledWith(3))
  })
})
