import { beforeEach, describe, expect, it } from 'vitest'
import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  sanitizeAppearance,
  sanitizeUiScale,
  UI_SCALE_LIMITS
} from '@renderer/lib/appearance'
import { useUiStore } from '@renderer/store/ui-store'

describe('apparence : taille, contraste, mouvement', () => {
  it('valide la taille : bornes, pas de 10 %, défaut pour une valeur invalide', () => {
    expect(sanitizeUiScale(undefined)).toBe(100)
    expect(sanitizeUiScale('grand')).toBe(100)
    expect(sanitizeUiScale(NaN)).toBe(100)
    expect(sanitizeUiScale(10)).toBe(UI_SCALE_LIMITS.min)
    expect(sanitizeUiScale(900)).toBe(UI_SCALE_LIMITS.max)
    expect(sanitizeUiScale(113)).toBe(110)
  })

  it('valide chaque champ séparément', () => {
    expect(sanitizeAppearance(null)).toEqual(DEFAULT_APPEARANCE)
    expect(sanitizeAppearance({ uiScale: 120, highContrast: 'oui', reduceMotion: true })).toEqual({
      uiScale: 120,
      highContrast: false,
      reduceMotion: true
    })
  })

  it('pose la variable et les attributs sur la racine, et les retire', () => {
    const root = document.createElement('html')
    applyAppearance(root, { uiScale: 130, highContrast: true, reduceMotion: true })
    expect(root.style.getPropertyValue('--ui-scale')).toBe('1.3')
    expect(root.dataset['contrast']).toBe('high')
    expect(root.dataset['motion']).toBe('reduced')
    applyAppearance(root, DEFAULT_APPEARANCE)
    expect(root.style.getPropertyValue('--ui-scale')).toBe('1')
    expect(root.dataset['contrast']).toBeUndefined()
    expect(root.dataset['motion']).toBeUndefined()
  })
})

describe('apparence dans le store', () => {
  beforeEach(() => {
    useUiStore.getState().setAppearance(DEFAULT_APPEARANCE)
  })

  it('modifie un réglage sans toucher aux autres, toujours validé', () => {
    useUiStore.getState().setAppearance({ highContrast: true })
    useUiStore.getState().setAppearance({ uiScale: 9999 })
    const s = useUiStore.getState()
    expect(s.highContrast).toBe(true)
    expect(s.uiScale).toBe(UI_SCALE_LIMITS.max)
    expect(s.reduceMotion).toBe(false)
  })
})
