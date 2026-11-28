import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import '@renderer/i18n'
import { App } from '@renderer/App'
import { buildCommands, filterCommands } from '@renderer/features/commands/commands'
import {
  enterFocusMode,
  exitFocusMode,
  toggleFocusMode
} from '@renderer/features/focus/focus-actions'
import { FocusBar } from '@renderer/features/focus/FocusBar'
import { FocusController } from '@renderer/features/focus/FocusController'
import { FocusHud } from '@renderer/features/focus/FocusHud'
import { IDLE_HIDE_MS } from '@renderer/features/focus/use-idle-reveal'
import i18n from '@renderer/i18n'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useEditorStore } from '@renderer/store/editor-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useUiStore } from '@renderer/store/ui-store'
import { makeNode } from './fixtures'

const scene = makeNode(2, 'scene', 1, 0, { title: 'La tempête', wordCount: 40 })
const chapter = makeNode(1, 'chapter', null, 0, { title: 'Chapitre 1' })

let setFullScreen: ReturnType<typeof vi.fn>
let fullScreenListener: ((fullScreen: boolean) => void) | null

function seed(): void {
  useUiStore.setState({
    view: 'workspace',
    section: 'cartable',
    focusMode: false,
    paletteOpen: false
  })
  useCartableStore.setState({ view: 'write' })
  useProjectStore.setState({
    nodes: [chapter, scene],
    selectedNodeId: 2,
    noticeKey: null,
    saveStatus: 'idle'
  })
  useFocusSettings.getState().reset()
  useEditorSettings.getState().update({ sessionGoal: null })
  useEditorStore.setState({ stats: null })
  useSearchStore.setState({ open: false })
}

beforeEach(() => {
  setFullScreen = vi.fn(() => Promise.resolve())
  fullScreenListener = null
  window.imagina = {
    setFullScreen,
    onFullScreenChange: (handler: (fullScreen: boolean) => void) => {
      fullScreenListener = handler
      return () => {
        fullScreenListener = null
      }
    },
    onFlushRequest: () => () => undefined,
    setThemeSource: () => Promise.resolve()
  } as unknown as typeof window.imagina
  seed()
})

afterEach(() => {
  vi.useRealTimers()
  act(() => useUiStore.setState({ focusMode: false }))
})

describe('entrer et sortir du mode', () => {
  it('entre dans le mode avec une scène sélectionnée, en vue « écrire »', () => {
    useCartableStore.setState({ view: 'cards' })
    useUiStore.setState({ section: 'monde' })
    expect(enterFocusMode()).toBe(true)
    expect(useUiStore.getState()).toMatchObject({ focusMode: true, section: 'cartable' })
    expect(useCartableStore.getState().view).toBe('write')
    exitFocusMode()
    expect(useUiStore.getState().focusMode).toBe(false)
  })

  it('refuse sans scène (chapitre, corbeille, rien) et explique pourquoi', () => {
    for (const nodes of [
      [chapter],
      [chapter, { ...scene, trashed: true }],
      [] as (typeof scene)[]
    ]) {
      useProjectStore.setState({ nodes, selectedNodeId: nodes.length > 0 ? 2 : null })
      useProjectStore.setState({ noticeKey: null })
      expect(enterFocusMode()).toBe(false)
      expect(useProjectStore.getState().noticeKey).toBe('notices.focusNeedsScene')
    }
    expect(i18n.t('notices.focusNeedsScene')).toMatch(/scène/)
    expect(useUiStore.getState().focusMode).toBe(false)
  })

  it('refuse hors espace de travail (accueil)', () => {
    useUiStore.setState({ view: 'home' })
    expect(enterFocusMode()).toBe(false)
  })

  it('bascule', () => {
    toggleFocusMode()
    expect(useUiStore.getState().focusMode).toBe(true)
    toggleFocusMode()
    expect(useUiStore.getState().focusMode).toBe(false)
  })

  it('n’est jamais mémorisé et se coupe en fermant le projet', () => {
    useUiStore.getState().setFocusMode(true)
    const stored = JSON.parse(localStorage.getItem('imagina-ui') ?? '{}') as {
      state?: Record<string, unknown>
    }
    expect(stored.state).not.toHaveProperty('focusMode')
    useUiStore.getState().closeProject()
    expect(useUiStore.getState().focusMode).toBe(false)
  })
})

describe('raccourcis', () => {
  it('F11 bascule le mode (et prévient s’il n’y a pas de scène)', () => {
    render(<App />)
    const ok = fireEvent.keyDown(window, { key: 'F11' })
    expect(ok).toBe(false) // preventDefault : le navigateur ne prend pas la main
    expect(useUiStore.getState().focusMode).toBe(true)
    fireEvent.keyDown(window, { key: 'F11' })
    expect(useUiStore.getState().focusMode).toBe(false)

    useProjectStore.setState({ nodes: [], selectedNodeId: null })
    fireEvent.keyDown(window, { key: 'F11' })
    expect(useUiStore.getState().focusMode).toBe(false)
    expect(useProjectStore.getState().noticeKey).toBe('notices.focusNeedsScene')
  })

  it('Échap quitte le mode, sauf si une palette ou une fenêtre est ouverte', () => {
    render(<App />)
    act(() => useUiStore.getState().setFocusMode(true))

    act(() => useUiStore.getState().openPalette())
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useUiStore.getState().focusMode).toBe(true)
    act(() => useUiStore.getState().closePalette())

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    const input = document.createElement('input')
    dialog.append(input)
    document.body.append(dialog)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(useUiStore.getState().focusMode).toBe(true)
    dialog.remove()

    // Une suggestion @ ou un menu contextuel ouvert garde son Échap, même si le focus est ailleurs.
    for (const open of ['mention-menu', 'menu']) {
      const overlay = document.createElement('div')
      if (open === 'menu') overlay.setAttribute('role', 'menu')
      else overlay.className = 'mention-menu'
      document.body.append(overlay)
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(useUiStore.getState().focusMode).toBe(true)
      overlay.remove()
    }

    // ProseMirror empêche toujours l'action par défaut d'Échap : cela ne doit pas bloquer la sortie.
    const text = document.createElement('div')
    text.className = 'tiptap'
    text.addEventListener('keydown', (e) => e.preventDefault())
    document.body.append(text)
    fireEvent.keyDown(text, { key: 'Escape' })
    expect(useUiStore.getState().focusMode).toBe(false)
    text.remove()
    act(() => useUiStore.getState().setFocusMode(true))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useUiStore.getState().focusMode).toBe(false)
  })

  it('ne fait rien sur l’écran d’accueil', () => {
    useUiStore.setState({ view: 'home' })
    render(<App />)
    fireEvent.keyDown(window, { key: 'F11' })
    expect(useUiStore.getState().focusMode).toBe(false)
  })
})

describe('commandes de la palette', () => {
  const t = i18n.t.bind(i18n)

  it('propose le mode, la machine à écrire et les trois niveaux de focus', () => {
    const commands = buildCommands(t)
    const ids = commands.map((c) => c.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'toggle-focus-mode',
        'toggle-typewriter',
        'focus-level-off',
        'focus-level-sentence',
        'focus-level-paragraph'
      ])
    )
    expect(filterCommands(commands, 'sans distraction').map((c) => c.id)).toContain(
      'toggle-focus-mode'
    )
    expect(filterCommands(commands, 'machine a ecrire').map((c) => c.id)).toContain(
      'toggle-typewriter'
    )
  })

  it('les commandes agissent sur les réglages', () => {
    const run = (id: string): void =>
      buildCommands(t)
        .find((c) => c.id === id)
        ?.run()
    run('toggle-typewriter')
    expect(useFocusSettings.getState().typewriter).toBe(true)
    run('toggle-typewriter')
    expect(useFocusSettings.getState().typewriter).toBe(false)
    run('focus-level-sentence')
    expect(useFocusSettings.getState().focusLevel).toBe('sentence')
    run('toggle-focus-mode')
    expect(useUiStore.getState().focusMode).toBe(true)
  })
})

describe('FocusController', () => {
  it('met la fenêtre en plein écran à l’entrée et la rétablit à la sortie', () => {
    render(<FocusController />)
    expect(setFullScreen).not.toHaveBeenCalled()
    act(() => useUiStore.getState().setFocusMode(true))
    expect(setFullScreen).toHaveBeenLastCalledWith(true)
    act(() => useUiStore.getState().setFocusMode(false))
    expect(setFullScreen).toHaveBeenLastCalledWith(false)
  })

  it('ne touche pas à la fenêtre si l’option plein écran est coupée', () => {
    useFocusSettings.getState().update({ fullscreen: false })
    render(<FocusController />)
    act(() => useUiStore.getState().setFocusMode(true))
    expect(setFullScreen).not.toHaveBeenCalled()
  })

  it('quitte le mode quand le système quitte le plein écran', () => {
    render(<FocusController />)
    act(() => useUiStore.getState().setFocusMode(true))
    act(() => fullScreenListener?.(true))
    expect(useUiStore.getState().focusMode).toBe(true)
    act(() => fullScreenListener?.(false))
    expect(useUiStore.getState().focusMode).toBe(false)
  })

  it('ne quitte pas le mode si le plein écran n’a pas été demandé', () => {
    useFocusSettings.getState().update({ fullscreen: false })
    render(<FocusController />)
    act(() => useUiStore.getState().setFocusMode(true))
    act(() => fullScreenListener?.(false))
    expect(useUiStore.getState().focusMode).toBe(true)
  })

  it('rétablit la fenêtre si l’interface disparaît (projet fermé)', () => {
    const { unmount } = render(<FocusController />)
    act(() => useUiStore.getState().setFocusMode(true))
    unmount()
    expect(setFullScreen).toHaveBeenLastCalledWith(false)
  })

  it.each([
    [
      'la scène est mise à la corbeille',
      () => useProjectStore.setState({ nodes: [chapter, { ...scene, trashed: true }] })
    ],
    ['la scène n’est plus sélectionnée', () => useProjectStore.setState({ selectedNodeId: null })],
    ['la vue change', () => useCartableStore.setState({ view: 'cards' })],
    ['la section change', () => useUiStore.setState({ section: 'monde' })],
    ['une recherche est demandée', () => useSearchStore.setState({ open: true })]
  ])('quitte le mode quand %s', (_label, change) => {
    render(<FocusController />)
    act(() => useUiStore.getState().setFocusMode(true))
    expect(useUiStore.getState().focusMode).toBe(true)
    act(change)
    expect(useUiStore.getState().focusMode).toBe(false)
  })
})

describe('FocusBar', () => {
  it('affiche le titre de la scène et sort du mode au clic', () => {
    act(() => useUiStore.getState().setFocusMode(true))
    render(<FocusBar />)
    expect(screen.getByTestId('focus-title')).toHaveTextContent('La tempête')
    fireEvent.click(screen.getByTestId('focus-exit'))
    expect(useUiStore.getState().focusMode).toBe(false)
  })

  it('bascule la machine à écrire et fait défiler les niveaux de focus', () => {
    act(() => useUiStore.getState().setFocusMode(true))
    render(<FocusBar />)
    const typewriter = screen.getByTestId('focus-bar-typewriter')
    expect(typewriter).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(typewriter)
    expect(useFocusSettings.getState().typewriter).toBe(true)
    expect(typewriter).toHaveAttribute('aria-pressed', 'true')

    const level = screen.getByTestId('focus-bar-level')
    const seen: string[] = []
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(level)
      seen.push(useFocusSettings.getState().focusLevel)
    }
    expect(seen).toEqual(['sentence', 'paragraph', 'off'])
  })

  it('ouvre les réglages, qui modifient les préférences, puis les ferme (Échap, sans quitter le mode)', async () => {
    // L'espace de travail est chargé à la demande : sous forte charge (toute la suite en parallèle),
    // sa première transformation par Vite dépasse la seconde d'attente par défaut de findBy.
    await import('@renderer/features/workspace/Workspace')
    render(<App />) // l'espace de travail affiche lui-même la barre en mode sans distraction
    act(() => useUiStore.getState().enterWorkspace())
    act(() => useUiStore.getState().setFocusMode(true))
    fireEvent.click(await screen.findByTestId('focus-bar-settings'))
    const panel = screen.getByTestId('focus-settings')
    expect(panel).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('focus-typewriter'))
    expect(useFocusSettings.getState().typewriter).toBe(true)
    fireEvent.change(screen.getByTestId('focus-level'), { target: { value: 'paragraph' } })
    expect(useFocusSettings.getState().focusLevel).toBe('paragraph')
    fireEvent.change(screen.getByTestId('focus-background'), { target: { value: 'sepia' } })
    expect(useFocusSettings.getState().background).toBe('sepia')
    fireEvent.click(screen.getByTestId('focus-sounds'))
    expect(useFocusSettings.getState().sounds).toBe(true)
    fireEvent.click(screen.getByTestId('focus-counter-toggle'))
    expect(useFocusSettings.getState().showCounter).toBe(false)
    fireEvent.click(screen.getByTestId('focus-fullscreen'))
    expect(useFocusSettings.getState().fullscreen).toBe(false)

    fireEvent.keyDown(screen.getByTestId('focus-level'), { key: 'Escape' })
    expect(screen.queryByTestId('focus-settings')).not.toBeInTheDocument()
    expect(useUiStore.getState().focusMode).toBe(true)
  })

  it('règle l’objectif de séance et refuse une saisie invalide', () => {
    act(() => useUiStore.getState().setFocusMode(true))
    render(<FocusBar />)
    fireEvent.click(screen.getByTestId('focus-bar-settings'))
    const field = screen.getByTestId('focus-session-goal')
    fireEvent.change(field, { target: { value: '500' } })
    fireEvent.blur(field)
    expect(useEditorSettings.getState().sessionGoal).toBe(500)
    fireEvent.change(field, { target: { value: 'abc' } })
    expect(field).toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(field)
    expect(useEditorSettings.getState().sessionGoal).toBe(500)
    fireEvent.change(field, { target: { value: '' } })
    fireEvent.blur(field)
    expect(useEditorSettings.getState().sessionGoal).toBeNull()
  })

  it('« rétablir » ne touche pas aux réglages de l’éditeur', () => {
    useEditorSettings.getState().update({ fontSize: 24 })
    act(() => useUiStore.getState().setFocusMode(true))
    render(<FocusBar />)
    fireEvent.click(screen.getByTestId('focus-bar-settings'))
    fireEvent.click(screen.getByTestId('focus-typewriter'))
    fireEvent.click(screen.getByText('Rétablir les réglages du mode'))
    expect(useFocusSettings.getState().typewriter).toBe(false)
    expect(useEditorSettings.getState().fontSize).toBe(24)
  })

  describe('réapparition', () => {
    const bar = (): HTMLElement => screen.getByTestId('focus-bar')

    it('visible un instant à l’entrée, puis masquée après inactivité', () => {
      vi.useFakeTimers()
      act(() => useUiStore.getState().setFocusMode(true))
      render(<FocusBar />)
      expect(bar()).toHaveAttribute('data-visible', 'true')
      act(() => void vi.advanceTimersByTime(IDLE_HIDE_MS + 10))
      expect(bar()).toHaveAttribute('data-visible', 'false')
    })

    it('réapparaît au mouvement de la souris, pas au mouvement nul', () => {
      vi.useFakeTimers()
      act(() => useUiStore.getState().setFocusMode(true))
      render(<FocusBar />)
      act(() => void vi.advanceTimersByTime(IDLE_HIDE_MS + 10))
      // Mouvement nul : contenu déplacé sous une souris immobile (défilement machine à écrire).
      act(
        () => void window.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: 0 }))
      )
      expect(bar()).toHaveAttribute('data-visible', 'false')
      act(
        () => void window.dispatchEvent(new MouseEvent('mousemove', { movementX: 4, movementY: 1 }))
      )
      expect(bar()).toHaveAttribute('data-visible', 'true')
      act(() => void vi.advanceTimersByTime(IDLE_HIDE_MS + 10))
      expect(bar()).toHaveAttribute('data-visible', 'false')
    })

    it('se masque dès qu’on tape dans le texte, pas pour un raccourci', () => {
      vi.useFakeTimers()
      act(() => useUiStore.getState().setFocusMode(true))
      const text = document.createElement('div')
      text.className = 'tiptap'
      document.body.append(text)
      render(<FocusBar />)
      expect(bar()).toHaveAttribute('data-visible', 'true')
      fireEvent.keyDown(text, { key: 'a', ctrlKey: true })
      expect(bar()).toHaveAttribute('data-visible', 'true')
      fireEvent.keyDown(text, { key: 'a' })
      expect(bar()).toHaveAttribute('data-visible', 'false')
      text.remove()
    })

    it('reste visible quand les réglages sont ouverts', () => {
      vi.useFakeTimers()
      act(() => useUiStore.getState().setFocusMode(true))
      render(<FocusBar />)
      fireEvent.click(screen.getByTestId('focus-bar-settings'))
      act(() => void vi.advanceTimersByTime(IDLE_HIDE_MS * 3))
      expect(bar()).toHaveAttribute('data-visible', 'true')
    })

    it('est atteignable au clavier : le focus la rend visible', () => {
      vi.useFakeTimers()
      act(() => useUiStore.getState().setFocusMode(true))
      render(<FocusBar />)
      act(() => void vi.advanceTimersByTime(IDLE_HIDE_MS + 10))
      expect(bar()).toHaveAttribute('data-visible', 'false')
      fireEvent.focus(screen.getByTestId('focus-exit'))
      expect(bar()).toHaveAttribute('data-visible', 'true')
    })
  })
})

describe('FocusHud', () => {
  function liveStats(words: number): void {
    act(() =>
      useEditorStore.setState({
        stats: { nodeId: 2, words, chars: 0, charsNoSpaces: 0, readingMinutes: 0 }
      })
    )
  }

  it('affiche le nombre de mots de la scène en direct', () => {
    liveStats(1234)
    render(<FocusHud />)
    expect(screen.getByTestId('focus-words')).toHaveTextContent(/1\s234 mots/)
    liveStats(1)
    expect(screen.getByTestId('focus-words')).toHaveTextContent(/1 mot$/)
  })

  it('peut masquer le compteur', () => {
    useFocusSettings.getState().update({ showCounter: false })
    render(<FocusHud />)
    expect(screen.queryByTestId('focus-hud')).not.toBeInTheDocument()
  })

  it('montre la progression de la séance quand un objectif est défini', () => {
    useEditorSettings.getState().update({ sessionGoal: 100 })
    useProjectStore.setState({ projectWordCount: 40, sessionStartWords: 0 })
    liveStats(40)
    const { container } = render(<FocusHud />)
    expect(screen.getByTestId('focus-session')).toHaveTextContent('Séance 40 / 100')
    expect(screen.getByTestId('focus-session')).toHaveAttribute('data-reached', 'false')
    expect(container.querySelector<HTMLElement>('.focus-progress')?.style.width).toBe('40%')
  })

  it('aucune progression sans objectif', () => {
    const { container } = render(<FocusHud />)
    expect(screen.queryByTestId('focus-session')).not.toBeInTheDocument()
    expect(container.querySelector('.focus-progress')).toBeNull()
  })

  it('signale un échec d’enregistrement même interface masquée', () => {
    useProjectStore.setState({ saveStatus: 'error' })
    render(<FocusHud />)
    expect(screen.getByTestId('focus-save-error')).toHaveAttribute('role', 'alert')
    expect(screen.getByTestId('focus-save-error')).toHaveTextContent(/Échec de l'enregistrement/)
  })
})
