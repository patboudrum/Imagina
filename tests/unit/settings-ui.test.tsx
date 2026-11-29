import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_APP_SETTINGS, type AppSettings } from '@shared/app-settings'
import { CommandPalette } from '@renderer/features/commands/CommandPalette'
import { useGlobalShortcuts } from '@renderer/features/commands/use-shortcuts'
import { SettingsNav } from '@renderer/features/settings/SettingsNav'
import { SettingsStage } from '@renderer/features/settings/SettingsStage'
import { DEFAULT_EDITOR_SETTINGS } from '@renderer/lib/editor-settings'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useGrammarStore } from '@renderer/store/grammar-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useSettingsStore } from '@renderer/store/settings-store'
import { useShortcuts } from '@renderer/store/shortcuts-store'
import { useUiStore } from '@renderer/store/ui-store'

type Mock = ReturnType<typeof vi.fn>
const ok = <T,>(data: T) => ({ ok: true as const, data })

let api: Record<string, Record<string, Mock> | Mock>

function install(): void {
  const saved: AppSettings = structuredClone(DEFAULT_APP_SETTINGS)
  api = {
    settings: {
      get: vi.fn(async () => ok(saved)),
      setBackup: vi.fn(async (patch: Partial<AppSettings['backup']>) =>
        ok({ backup: { ...saved.backup, ...patch } })
      )
    },
    backups: {
      list: vi.fn(async () =>
        ok([
          { fileName: 'a.db', reason: 'auto', createdAt: '2026-11-09T10:00:00.000Z', sizeBytes: 10 }
        ])
      ),
      create: vi.fn(async () => ok({ fileName: 'b.db' })),
      openFolder: vi.fn(async () => ok(null))
    },
    checkIntegrity: vi.fn(async () =>
      ok({ ok: true, problems: [], checkedAt: '2026-11-10T09:00:00.000Z' })
    ),
    getAppInfo: vi.fn(async () => ({ name: 'IMAGINA', version: '0.1.0', platform: 'linux' })),
    showLicenses: vi.fn(async () => undefined)
  }
  window.imagina = api as unknown as typeof window.imagina
}

const press = (init: KeyboardEventInit & { key: string }): void => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

beforeEach(() => {
  install()
  useShortcuts.setState({ overrides: {}, recording: false })
  useSettingsStore.setState({
    category: 'appearance',
    app: null,
    backups: [],
    integrity: null,
    busy: null,
    errorCode: null
  })
  useEditorSettings.setState({ ...DEFAULT_EDITOR_SETTINGS })
  useFocusSettings.getState().reset()
  useUiStore.setState({
    view: 'workspace',
    section: 'cartable',
    paletteOpen: false,
    focusMode: false,
    themeSource: 'system'
  })
  useProjectStore.setState({
    project: { path: '/p', meta: {}, recovery: { kind: 'none' } } as never
  })
})

function Layout(): React.JSX.Element {
  return (
    <>
      <SettingsNav />
      <SettingsStage />
    </>
  )
}

describe('Paramètres : navigation et pages', () => {
  it('propose les huit catégories et change de page', () => {
    render(<Layout />)
    expect(within(screen.getByTestId('settings-nav')).getAllByRole('button')).toHaveLength(8)
    expect(screen.getByRole('heading', { name: 'Apparence' })).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('settings-cat-editor'))
    expect(screen.getByRole('heading', { name: 'Éditeur' })).toBeInTheDocument()
    expect(screen.getByTestId('settings-cat-editor')).toHaveAttribute('aria-current', 'page')
  })

  it('Apparence : change le thème', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-theme-dark'))
    expect(useUiStore.getState().themeSource).toBe('dark')
    expect(screen.getByTestId('settings-theme-dark')).toHaveAttribute('aria-pressed', 'true')
  })

  it('Apparence : taille de l’interface, contraste renforcé et mouvement réduit', () => {
    render(<Layout />)
    fireEvent.change(screen.getByLabelText("Taille de l'interface"), { target: { value: '130' } })
    expect(useUiStore.getState().uiScale).toBe(130)
    expect(screen.getByText('130 %')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('settings-contrast'))
    fireEvent.click(screen.getByTestId('settings-motion'))
    expect(useUiStore.getState().highContrast).toBe(true)
    expect(useUiStore.getState().reduceMotion).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Rétablir l'apparence/ }))
    expect(useUiStore.getState().uiScale).toBe(100)
    expect(useUiStore.getState().highContrast).toBe(false)
    expect(useUiStore.getState().reduceMotion).toBe(false)
  })

  it('Éditeur : la page d’écriture (papier, sépia) change l’aperçu et se mémorise', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-editor'))
    const preview = screen.getByTestId('settings-preview')
    expect(preview).not.toHaveAttribute('data-editor-theme')
    fireEvent.click(screen.getByTestId('settings-page-sepia'))
    expect(useEditorSettings.getState().theme).toBe('sepia')
    expect(preview).toHaveAttribute('data-editor-theme', 'sepia')
    expect(screen.getByTestId('settings-page-sepia')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByTestId('settings-page-auto'))
    expect(preview).not.toHaveAttribute('data-editor-theme')
  })

  it('Éditeur : modifie les réglages de l’éditeur (validés) et les rétablit', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-editor'))
    fireEvent.change(screen.getByTestId('settings-font'), { target: { value: 'inter' } })
    fireEvent.change(screen.getByLabelText('Taille du texte'), { target: { value: '24' } })
    expect(useEditorSettings.getState().fontFamily).toBe('inter')
    expect(useEditorSettings.getState().fontSize).toBe(24)
    fireEvent.click(screen.getByTestId('settings-french-typography'))
    expect(useEditorSettings.getState().frenchTypography).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /Rétablir/ }))
    expect(useEditorSettings.getState().fontSize).toBe(DEFAULT_EDITOR_SETTINGS.fontSize)
  })

  it('Sans distraction : modifie les réglages du mode', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-focus'))
    fireEvent.click(screen.getByTestId('settings-typewriter'))
    fireEvent.change(screen.getByTestId('settings-focus-level'), { target: { value: 'sentence' } })
    expect(useFocusSettings.getState().typewriter).toBe(true)
    expect(useFocusSettings.getState().focusLevel).toBe('sentence')
  })

  it('Correction : réglage global, et dictionnaire seulement avec un projet', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-correction'))
    const spy = vi.spyOn(useGrammarStore.getState(), 'setGlobalEnabled')
    fireEvent.click(screen.getByTestId('settings-grammar'))
    expect(useEditorSettings.getState().grammarEnabled).toBe(false)
    spy.mockRestore()
    fireEvent.click(screen.getByTestId('settings-open-dictionary'))
    expect(useGrammarStore.getState().dialogOpen).toBe(true)
  })

  it('Correction : sans projet, pas de dictionnaire', () => {
    useProjectStore.setState({ project: null })
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-correction'))
    expect(screen.queryByTestId('settings-open-dictionary')).toBeNull()
  })
})

describe('Paramètres : sauvegardes et intégrité', () => {
  it('charge les réglages, les modifie et affiche la dernière copie', async () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-backups'))
    const interval = (await screen.findByTestId('settings-bk-interval')) as HTMLSelectElement
    await waitFor(() => expect(interval.value).toBe('10'))
    fireEvent.change(interval, { target: { value: '30' } })
    await waitFor(() =>
      expect((api['settings'] as Record<string, Mock>)['setBackup']).toHaveBeenCalledWith({
        autoIntervalMinutes: 30
      })
    )
    fireEvent.change(screen.getByTestId('settings-bk-recent'), { target: { value: '20' } })
    fireEvent.change(screen.getByTestId('settings-bk-daily'), { target: { value: '0' } })
    const calls = (api['settings'] as Record<string, Mock>)['setBackup']!.mock.calls.map(
      (c) => c[0]
    )
    expect(calls).toContainEqual({ keepRecent: 20 })
    expect(calls).toContainEqual({ keepDailyDays: 0 })
    await screen.findByText(/Dernière copie/)
  })

  it('affiche aussi une valeur hors des choix usuels (fichier modifié à la main)', async () => {
    ;((api['settings'] as Record<string, Mock>)['get'] as Mock).mockResolvedValue(
      ok({ backup: { autoIntervalMinutes: 10, keepRecent: 12, keepDailyDays: 14 } })
    )
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-backups'))
    const recent = (await screen.findByTestId('settings-bk-recent')) as HTMLSelectElement
    await waitFor(() => expect(recent.value).toBe('12'))
  })

  it('sauvegarde maintenant, ouvre le dossier, vérifie l’intégrité', async () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-backups'))
    fireEvent.click(await screen.findByTestId('settings-backup-now'))
    await waitFor(() =>
      expect((api['backups'] as Record<string, Mock>)['create']).toHaveBeenCalledTimes(1)
    )
    fireEvent.click(screen.getByTestId('settings-open-backups'))
    expect((api['backups'] as Record<string, Mock>)['openFolder']).toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('settings-check-integrity'))
    expect(await screen.findByText(/Aucun problème détecté/)).toBeInTheDocument()
  })

  it('signale des anomalies avec les messages techniques', async () => {
    ;(api['checkIntegrity'] as Mock).mockResolvedValue(
      ok({
        ok: false,
        problems: ['clé étrangère : node → node'],
        checkedAt: '2026-11-10T09:00:00Z'
      })
    )
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-backups'))
    fireEvent.click(await screen.findByTestId('settings-check-integrity'))
    expect(await screen.findByText(/anomalies/)).toBeInTheDocument()
    expect(screen.getByText('clé étrangère : node → node')).toBeInTheDocument()
  })

  it('sans projet : réglages globaux seulement', async () => {
    useProjectStore.setState({ project: null })
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-backups'))
    expect(await screen.findByTestId('settings-bk-interval')).toBeInTheDocument()
    expect(screen.queryByTestId('settings-check-integrity')).toBeNull()
  })
})

describe('Paramètres : raccourcis', () => {
  it('liste toutes les actions avec leurs touches actuelles', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'))
    const palette = screen.getByTestId('shortcut-palette')
    expect(within(palette).getByText('Ctrl+K')).toBeInTheDocument()
    expect(within(palette).getByText('Ctrl+P')).toBeInTheDocument()
    expect(
      within(screen.getByTestId('shortcut-search-project')).getByText('Ctrl+Maj+F')
    ).toBeTruthy()
    expect(
      within(screen.getByTestId('shortcut-toggle-theme')).getByText('Aucun raccourci')
    ).toBeTruthy()
  })

  it('enregistre une nouvelle combinaison et suspend les raccourcis pendant la saisie', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'))
    fireEvent.click(screen.getByTestId('shortcut-add-toggle-theme'))
    expect(useShortcuts.getState().recording).toBe(true)
    press({ key: 'j', code: 'KeyJ', altKey: true })
    expect(useShortcuts.getState().overrides['toggle-theme']).toEqual(['Alt+J'])
    expect(useShortcuts.getState().recording).toBe(false)
    expect(within(screen.getByTestId('shortcut-toggle-theme')).getByText('Alt+J')).toBeTruthy()
  })

  it('Échap annule l’enregistrement', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'))
    fireEvent.click(screen.getByTestId('shortcut-add-toggle-theme'))
    press({ key: 'Escape', code: 'Escape' })
    expect(useShortcuts.getState().recording).toBe(false)
    expect(useShortcuts.getState().overrides).toEqual({})
  })

  it('refuse une combinaison réservée avec un message', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'))
    fireEvent.click(screen.getByTestId('shortcut-add-toggle-theme'))
    press({ key: 'c', code: 'KeyC', ctrlKey: true })
    expect(screen.getByText(/réservée à l'édition du texte/)).toBeInTheDocument()
    expect(useShortcuts.getState().overrides).toEqual({})
  })

  it('signale un conflit, puis le reprend à la demande', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'))
    fireEvent.click(screen.getByTestId('shortcut-add-toggle-theme'))
    press({ key: 'F11', code: 'F11' })
    const alert = screen.getByTestId('shortcut-conflict')
    expect(alert).toHaveTextContent('F11 est déjà utilisé')
    expect(useShortcuts.getState().overrides).toEqual({})
    fireEvent.click(screen.getByTestId('shortcut-takeover'))
    expect(useShortcuts.getState().overrides['toggle-theme']).toEqual(['F11'])
    expect(useShortcuts.getState().overrides['toggle-focus-mode']).toEqual([])
  })

  it('retire, rétablit une action et rétablit tout', () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'))
    fireEvent.click(
      within(screen.getByTestId('shortcut-palette')).getByRole('button', {
        name: /Retirer Ctrl\+P/
      })
    )
    expect(useShortcuts.getState().overrides['palette']).toEqual(['Mod+K'])
    fireEvent.click(screen.getByTestId('shortcut-reset-palette'))
    expect(useShortcuts.getState().overrides['palette']).toBeUndefined()
    useShortcuts.getState().add('toggle-theme', 'Alt+J')
    fireEvent.click(screen.getByTestId('shortcuts-reset-all'))
    expect(useShortcuts.getState().overrides).toEqual({})
  })
})

describe('Paramètres : à propos', () => {
  it('indique la licence et ouvre le dossier des licences', async () => {
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-about'))
    expect(await screen.findByText(/GNU GPL version 3 ou ultérieure/)).toBeInTheDocument()
    expect(screen.getByText(/Patrick Boutin/)).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('settings-licenses'))
    expect(api['showLicenses']).toHaveBeenCalledTimes(1)
  })

  it('affiche la version et rétablit les réglages d’interface après confirmation', async () => {
    useEditorSettings.getState().update({ fontSize: 24 })
    useUiStore.setState({ themeSource: 'dark', uiScale: 140, highContrast: true })
    useShortcuts.getState().add('toggle-theme', 'Alt+J')
    render(<Layout />)
    fireEvent.click(screen.getByTestId('settings-cat-about'))
    expect(await screen.findByText('IMAGINA 0.1.0')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('settings-reset-all'))
    // Rien ne change avant la confirmation.
    expect(useEditorSettings.getState().fontSize).toBe(24)
    fireEvent.click(screen.getByTestId('confirm-ok'))
    expect(useEditorSettings.getState().fontSize).toBe(DEFAULT_EDITOR_SETTINGS.fontSize)
    expect(useUiStore.getState().themeSource).toBe('system')
    expect(useUiStore.getState().uiScale).toBe(100)
    expect(useUiStore.getState().highContrast).toBe(false)
    expect(useShortcuts.getState().overrides).toEqual({})
  })
})

function Shortcuts(): React.JSX.Element {
  useGlobalShortcuts()
  return <CommandPalette />
}

describe('raccourcis globaux', () => {
  it('Ctrl+K ouvre et ferme la palette ; Ctrl+P aussi', () => {
    render(<Shortcuts />)
    press({ key: 'k', code: 'KeyK', ctrlKey: true })
    expect(useUiStore.getState().paletteOpen).toBe(true)
    press({ key: 'k', code: 'KeyK', ctrlKey: true })
    expect(useUiStore.getState().paletteOpen).toBe(false)
    press({ key: 'p', code: 'KeyP', ctrlKey: true })
    expect(useUiStore.getState().paletteOpen).toBe(true)
  })

  it('Ctrl+2 va au Monde (touche physique : fonctionne sur AZERTY)', () => {
    render(<Shortcuts />)
    press({ key: 'é', code: 'Digit2', ctrlKey: true })
    expect(useUiStore.getState().section).toBe('monde')
    press({ key: ',', code: 'Comma', ctrlKey: true })
    expect(useUiStore.getState().section).toBe('parametres')
  })

  it('suit les raccourcis personnalisés : l’ancien ne marche plus', () => {
    render(<Shortcuts />)
    useShortcuts.getState().remove('goto-monde', 'Mod+2')
    useShortcuts.getState().add('goto-monde', 'Alt+M')
    press({ key: '2', code: 'Digit2', ctrlKey: true })
    expect(useUiStore.getState().section).toBe('cartable')
    press({ key: 'm', code: 'KeyM', altKey: true })
    expect(useUiStore.getState().section).toBe('monde')
  })

  it('un raccourci désactivé ne fait rien', () => {
    render(<Shortcuts />)
    useShortcuts.getState().remove('goto-monde', 'Mod+2')
    press({ key: '2', code: 'Digit2', ctrlKey: true })
    expect(useUiStore.getState().section).toBe('cartable')
  })

  it('ne réagit pas pendant l’enregistrement d’un raccourci ni hors de l’espace de travail', () => {
    render(<Shortcuts />)
    useShortcuts.getState().setRecording(true)
    press({ key: 'k', code: 'KeyK', ctrlKey: true })
    expect(useUiStore.getState().paletteOpen).toBe(false)
    useShortcuts.getState().setRecording(false)
    useUiStore.setState({ view: 'home' })
    press({ key: 'k', code: 'KeyK', ctrlKey: true })
    expect(useUiStore.getState().paletteOpen).toBe(false)
  })

  it('n’empêche pas F3 quand il n’y a aucun résultat de recherche', () => {
    render(<Shortcuts />)
    const event = new KeyboardEvent('keydown', { key: 'F3', code: 'F3', cancelable: true })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(false)
  })

  it('ignore la répétition d’une touche maintenue', () => {
    render(<Shortcuts />)
    press({ key: 'k', code: 'KeyK', ctrlKey: true, repeat: true })
    expect(useUiStore.getState().paletteOpen).toBe(false)
  })

  it('la palette affiche le raccourci de chaque commande', () => {
    useUiStore.setState({ paletteOpen: true })
    render(<Shortcuts />)
    const row = screen.getByText('Aller à : Monde').closest('li')!
    expect(within(row).getByText('Ctrl+2')).toBeInTheDocument()
  })
})
