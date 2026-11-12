import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EDITOR_SETTINGS,
  EDITOR_LIMITS,
  editorCssVars,
  editorThemeAttr,
  sanitizeEditorSettings
} from '@renderer/lib/editor-settings'
import { useEditorSettings } from '@renderer/store/editor-settings-store'

describe('réglages d’affichage de l’éditeur', () => {
  it('retombe sur les valeurs par défaut pour des données absentes ou invalides', () => {
    expect(sanitizeEditorSettings(undefined)).toEqual(DEFAULT_EDITOR_SETTINGS)
    expect(sanitizeEditorSettings('n’importe quoi')).toEqual(DEFAULT_EDITOR_SETTINGS)
    expect(
      sanitizeEditorSettings({
        fontFamily: 'comic',
        fontSize: 'grand',
        lineHeight: NaN,
        columnWidth: null,
        frenchTypography: 'oui',
        sessionGoal: -4
      })
    ).toEqual(DEFAULT_EDITOR_SETTINGS)
  })

  it('borne les valeurs numériques', () => {
    const s = sanitizeEditorSettings({
      fontSize: 400,
      lineHeight: 0.1,
      columnWidth: 5,
      paragraphIndent: 99
    })
    expect(s.fontSize).toBe(EDITOR_LIMITS.fontSize.max)
    expect(s.lineHeight).toBe(EDITOR_LIMITS.lineHeight.min)
    expect(s.columnWidth).toBe(EDITOR_LIMITS.columnWidth.min)
    expect(s.paragraphIndent).toBe(EDITOR_LIMITS.paragraphIndent.max)
  })

  it('conserve des valeurs valides', () => {
    const s = sanitizeEditorSettings({
      fontFamily: 'inter',
      theme: 'sepia',
      fontSize: 20,
      lineHeight: 1.5,
      columnWidth: 80,
      paragraphIndent: 1.5,
      frenchTypography: false,
      grammarEnabled: false,
      sessionGoal: 500
    })
    expect(s).toEqual({
      fontFamily: 'inter',
      theme: 'sepia',
      fontSize: 20,
      lineHeight: 1.5,
      columnWidth: 80,
      paragraphIndent: 1.5,
      frenchTypography: false,
      grammarEnabled: false,
      sessionGoal: 500
    })
  })

  it('la page d’écriture : « auto » par défaut, une valeur inconnue y retombe', () => {
    expect(DEFAULT_EDITOR_SETTINGS.theme).toBe('auto')
    expect(sanitizeEditorSettings({ theme: 'néon' }).theme).toBe('auto')
    expect(sanitizeEditorSettings({ theme: 'paper' }).theme).toBe('paper')
    expect(editorThemeAttr({ theme: 'auto' })).toBeUndefined()
    expect(editorThemeAttr({ theme: 'sepia' })).toBe('sepia')
  })

  it('la correction est active par défaut et une valeur invalide retombe sur le défaut', () => {
    expect(DEFAULT_EDITOR_SETTINGS.grammarEnabled).toBe(true)
    expect(sanitizeEditorSettings({ grammarEnabled: 'non' }).grammarEnabled).toBe(true)
    expect(sanitizeEditorSettings({}).grammarEnabled).toBe(true)
  })

  it('produit des variables CSS', () => {
    const vars = editorCssVars({
      ...DEFAULT_EDITOR_SETTINGS,
      fontSize: 20,
      columnWidth: 60
    }) as Record<string, string>
    expect(vars['--editor-font-size']).toBe('20px')
    expect(vars['--editor-column']).toBe('60ch')
  })

  it('le magasin valide chaque modification et rétablit l’affichage sans toucher à l’objectif', () => {
    const store = useEditorSettings
    store.getState().update({ fontSize: 9999, sessionGoal: 300, frenchTypography: false })
    expect(store.getState().fontSize).toBe(EDITOR_LIMITS.fontSize.max)
    store.getState().reset()
    expect(store.getState().fontSize).toBe(DEFAULT_EDITOR_SETTINGS.fontSize)
    expect(store.getState().sessionGoal).toBe(300)
    expect(store.getState().frenchTypography).toBe(false)
    store.getState().update({ frenchTypography: true, sessionGoal: null })
  })
})
