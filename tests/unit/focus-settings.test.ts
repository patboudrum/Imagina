import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_FOCUS_SETTINGS, sanitizeFocusSettings } from '@renderer/lib/focus-settings'
import { useFocusSettings } from '@renderer/store/focus-settings-store'

describe('réglages du mode sans distraction', () => {
  beforeEach(() => useFocusSettings.getState().reset())

  it('retombe sur les valeurs par défaut quand le stockage est corrompu', () => {
    expect(sanitizeFocusSettings(null)).toEqual(DEFAULT_FOCUS_SETTINGS)
    expect(sanitizeFocusSettings('x')).toEqual(DEFAULT_FOCUS_SETTINGS)
    expect(
      sanitizeFocusSettings({
        typewriter: 'oui',
        focusLevel: 'phrase',
        background: 'rouge',
        sounds: 1,
        showCounter: null,
        fullscreen: undefined
      })
    ).toEqual(DEFAULT_FOCUS_SETTINGS)
  })

  it('conserve les valeurs valides', () => {
    const custom = {
      typewriter: true,
      focusLevel: 'sentence',
      background: 'slate',
      sounds: true,
      showCounter: false,
      fullscreen: false
    }
    expect(sanitizeFocusSettings(custom)).toEqual(custom)
  })

  it('par défaut : sons coupés, compteur affiché, plein écran, rien d’estompé', () => {
    expect(DEFAULT_FOCUS_SETTINGS).toMatchObject({
      sounds: false,
      showCounter: true,
      fullscreen: true,
      focusLevel: 'off',
      typewriter: false
    })
  })

  it('le store valide chaque modification et se rétablit', () => {
    const s = useFocusSettings.getState()
    s.update({ focusLevel: 'paragraph', typewriter: true })
    expect(useFocusSettings.getState()).toMatchObject({ focusLevel: 'paragraph', typewriter: true })
    s.update({ focusLevel: 'nimporte' as never })
    expect(useFocusSettings.getState().focusLevel).toBe('off')
    useFocusSettings.getState().reset()
    expect(useFocusSettings.getState().typewriter).toBe(false)
  })

  it('persiste les réglages dans le stockage local', () => {
    useFocusSettings.getState().update({ background: 'sepia' })
    const stored = JSON.parse(localStorage.getItem('imagina-focus') ?? '{}') as {
      state?: { background?: string }
    }
    expect(stored.state?.background).toBe('sepia')
  })
})
