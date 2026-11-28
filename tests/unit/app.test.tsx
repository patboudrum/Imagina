import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@renderer/i18n'
import { App } from '@renderer/App'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'

// L'espace de travail est chargé à la demande (phase 12c) : on attend qu'il soit affiché.
async function enterWorkspace(): Promise<void> {
  act(() => useUiStore.getState().enterWorkspace())
  await screen.findByTestId('workspace')
}

describe('application', () => {
  beforeEach(() => {
    useUiStore.setState({
      view: 'home',
      section: 'cartable',
      themeSource: 'system',
      inspectorOpen: true,
      paletteOpen: false
    })
    useProjectStore.setState({ project: null, nodes: [], recent: [], errorCode: null })
  })

  it("affiche l'écran d'accueil en français avec un état vide", () => {
    render(<App />)
    expect(screen.getByTestId('home-screen')).toBeInTheDocument()
    expect(screen.getByText(/Qu'allez-vous imaginer/)).toBeInTheDocument()
    expect(screen.getByText('Aucun projet récent pour le moment.')).toBeInTheDocument()
    expect(screen.getByTestId('new-project')).toBeEnabled()
    expect(screen.getByTestId('open-project')).toBeEnabled()
  })

  it("navigue entre les sections de l'espace de travail", async () => {
    render(<App />)
    await enterWorkspace()
    // Les parties différées de l'espace de travail se résolvent en tâche de fond : sous charge, le
    // titre peut changer un peu après le clic, d'où l'attente plutôt que la vérification immédiate.
    await waitFor(() => expect(screen.getByTestId('section-title')).toHaveTextContent('Cartable'))
    fireEvent.click(screen.getByTestId('nav-monde'))
    await waitFor(() => expect(screen.getByTestId('section-title')).toHaveTextContent('Monde'))
    fireEvent.click(screen.getByTestId('nav-statistiques'))
    await waitFor(() =>
      expect(screen.getByTestId('section-title')).toHaveTextContent('Statistiques')
    )
  })

  it("masque et affiche l'inspecteur", async () => {
    render(<App />)
    await enterWorkspace()
    expect(screen.getByTestId('inspector')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('toggle-inspector'))
    expect(screen.queryByTestId('inspector')).not.toBeInTheDocument()
  })

  it('bascule le thème et applique data-theme', () => {
    render(<App />)
    useUiStore.getState().setThemeSource('dark')
    // laisse React appliquer l'effet
    return Promise.resolve().then(() => {
      expect(document.documentElement.dataset['theme']).toBe('dark')
    })
  })

  it('ouvre la palette avec Ctrl+K, filtre et exécute une commande', async () => {
    render(<App />)
    await enterWorkspace()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'monde' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByTestId('section-title')).toHaveTextContent('Monde')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ferme la palette avec Échap', async () => {
    render(<App />)
    await enterWorkspace()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('propose la sauvegarde manuelle dans la palette', async () => {
    render(<App />)
    await enterWorkspace()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sauvegarde' } })
    expect(screen.getByText('Créer une sauvegarde maintenant')).toBeInTheDocument()
  })
})
