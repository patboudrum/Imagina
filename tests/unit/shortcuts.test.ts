import { beforeEach, describe, expect, it } from 'vitest'
import {
  actionFor,
  comboProblem,
  DEFAULT_SHORTCUTS,
  eventToCombo,
  findConflict,
  formatCombo,
  parseCombo,
  resolveBindings,
  sanitizeOverrides,
  SHORTCUT_IDS
} from '@renderer/lib/shortcuts'
import { isCustomized, useShortcuts } from '@renderer/store/shortcuts-store'

const ev = (
  key: string,
  mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {},
  code = ''
) => ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods })

describe('raccourcis : lecture d’un événement', () => {
  it('construit la combinaison canonique', () => {
    expect(eventToCombo(ev('k', { ctrlKey: true }))).toBe('Mod+K')
    expect(eventToCombo(ev('K', { ctrlKey: true, shiftKey: true }))).toBe('Mod+Shift+K')
    expect(eventToCombo(ev('f', { metaKey: true, shiftKey: true }))).toBe('Mod+Shift+F')
    expect(eventToCombo(ev('F3'))).toBe('F3')
    expect(eventToCombo(ev('F3', { shiftKey: true }))).toBe('Shift+F3')
    expect(eventToCombo(ev('ArrowDown', { altKey: true }))).toBe('Alt+ArrowDown')
    expect(eventToCombo(ev(',', { ctrlKey: true }))).toBe('Mod+,')
  })

  it('lit les chiffres par leur position (clavier AZERTY : Ctrl+& est le 1)', () => {
    expect(eventToCombo(ev('&', { ctrlKey: true }, 'Digit1'))).toBe('Mod+1')
    expect(eventToCombo(ev('1', { ctrlKey: true, shiftKey: true }, 'Digit1'))).toBe('Mod+Shift+1')
  })

  it('retombe sur la position pour une disposition non latine', () => {
    expect(eventToCombo(ev('к', { ctrlKey: true }, 'KeyR'))).toBe('Mod+R')
  })

  it('ignore les modificateurs seuls, les touches non gérées et AltGr (Ctrl+Alt)', () => {
    expect(eventToCombo(ev('Control', { ctrlKey: true }))).toBeNull()
    expect(eventToCombo(ev('Shift', { shiftKey: true }))).toBeNull()
    expect(eventToCombo(ev('Enter', { ctrlKey: true }))).toBeNull()
    expect(eventToCombo(ev('é', { ctrlKey: true, altKey: true }, 'Digit2'))).toBeNull()
  })
})

describe('raccourcis : validité', () => {
  it('décompose et refuse les combinaisons mal formées', () => {
    expect(parseCombo('Mod+Alt+Shift+K')).toEqual({ mod: true, alt: true, shift: true, key: 'K' })
    expect(parseCombo('Shift+Mod+K')).toBeNull() // mauvais ordre
    expect(parseCombo('Mod+Mod+K')).toBeNull()
    expect(parseCombo('Mod+')).toBeNull()
    expect(parseCombo('Mod+Enter')).toBeNull()
    expect(parseCombo('')).toBeNull()
  })

  it('exige un modificateur, sauf pour les touches F', () => {
    expect(comboProblem('K')).toBe('needs-modifier')
    expect(comboProblem('Shift+K')).toBe('needs-modifier')
    expect(comboProblem('F5')).toBeNull()
    expect(comboProblem('Shift+F3')).toBeNull()
    expect(comboProblem('Alt+K')).toBeNull()
    expect(comboProblem('Mod+K')).toBeNull()
  })

  it('refuse AltGr et les combinaisons réservées à l’édition', () => {
    expect(comboProblem('Mod+Alt+K')).toBe('altgr')
    for (const combo of ['Mod+C', 'Mod+V', 'Mod+Z', 'Mod+Shift+Z', 'Mod+B', 'Mod+Shift+8']) {
      expect(comboProblem(combo)).toBe('reserved')
    }
    expect(comboProblem('nimportequoi')).toBe('malformed')
  })

  it('affiche en français', () => {
    expect(formatCombo('Mod+Shift+F')).toBe('Ctrl+Maj+F')
    expect(formatCombo('Alt+ArrowDown')).toBe('Alt+↓')
    expect(formatCombo('F11')).toBe('F11')
  })
})

describe('raccourcis : valeurs par défaut', () => {
  it('sont toutes valides et sans conflit', () => {
    const seen = new Map<string, string>()
    for (const id of SHORTCUT_IDS) {
      for (const combo of DEFAULT_SHORTCUTS[id]) {
        expect(comboProblem(combo), `${id} ${combo}`).toBeNull()
        expect(seen.get(combo), `${combo} partagé`).toBeUndefined()
        seen.set(combo, id)
      }
    }
  })

  it('conservent les raccourcis historiques', () => {
    const b = resolveBindings({})
    expect(actionFor(b, 'Mod+K')).toBe('palette')
    expect(actionFor(b, 'Mod+P')).toBe('palette')
    expect(actionFor(b, 'Mod+Shift+F')).toBe('search-project')
    expect(actionFor(b, 'F3')).toBe('search-next')
    expect(actionFor(b, 'Shift+F3')).toBe('search-previous')
    expect(actionFor(b, 'F11')).toBe('toggle-focus-mode')
    expect(actionFor(b, 'Mod+Q')).toBeNull()
  })
})

describe('raccourcis : réglages enregistrés', () => {
  it('une action personnalisée remplace ses défauts, une liste vide la désactive', () => {
    const b = resolveBindings({ palette: ['Mod+J'], 'toggle-focus-mode': [] })
    expect(b.palette).toEqual(['Mod+J'])
    expect(actionFor(b, 'Mod+K')).toBeNull()
    expect(actionFor(b, 'F11')).toBeNull()
  })

  it('valide ce qui vient du stockage : ids inconnus, combinaisons invalides, doublons, limite', () => {
    const clean = sanitizeOverrides({
      palette: ['Mod+J', 'Mod+J', 'Mod+C', 'n’importe quoi', 42, 'Alt+1', 'Alt+2', 'Alt+3'],
      inconnu: ['Mod+L'],
      'add-scene': 'Mod+M'
    })
    expect(clean).toEqual({ palette: ['Mod+J', 'Alt+1', 'Alt+2'] })
    expect(sanitizeOverrides(null)).toEqual({})
    expect(sanitizeOverrides([])).toEqual({})
  })

  it('retire un conflit (la première action garde la combinaison), même contre un défaut', () => {
    // « palette » (avant dans la liste) reçoit F3 : « search-next » perd son défaut F3.
    const clean = sanitizeOverrides({ palette: ['F3'] })
    const b = resolveBindings(clean)
    expect(b.palette).toEqual(['F3'])
    expect(b['search-next']).toEqual([])
    expect(findConflict(b, 'F3', 'palette')).toBeNull()
  })
})

describe('raccourcis : magasin', () => {
  beforeEach(() => {
    useShortcuts.setState({ overrides: {}, recording: false })
  })

  it('ajoute une combinaison puis la retire', () => {
    const s = useShortcuts.getState()
    expect(s.add('add-scene', 'Alt+J')).toEqual({ ok: true })
    expect(useShortcuts.getState().overrides['add-scene']).toEqual(['Alt+N', 'Alt+J'])
    s.remove('add-scene', 'Alt+N')
    expect(useShortcuts.getState().overrides['add-scene']).toEqual(['Alt+J'])
    expect(isCustomized(useShortcuts.getState().overrides, 'add-scene')).toBe(true)
  })

  it('refuse un conflit en le nommant, sans rien modifier', () => {
    const result = useShortcuts.getState().add('add-scene', 'Mod+K')
    expect(result).toEqual({ ok: false, reason: 'conflict', conflictWith: 'palette' })
    expect(useShortcuts.getState().overrides).toEqual({})
  })

  it('refuse une combinaison réservée, trop de combinaisons, accepte une combinaison déjà présente', () => {
    const s = useShortcuts.getState()
    expect(s.add('add-scene', 'Mod+C')).toEqual({ ok: false, reason: 'reserved' })
    expect(s.add('add-scene', 'K')).toEqual({ ok: false, reason: 'needs-modifier' })
    expect(s.add('add-scene', 'Alt+N')).toEqual({ ok: true })
    expect(s.add('add-scene', 'Alt+J').ok).toBe(true)
    expect(s.add('add-scene', 'Alt+L').ok).toBe(true)
    expect(s.add('add-scene', 'Alt+M')).toEqual({ ok: false, reason: 'full' })
  })

  it('rétablit une action ou tout', () => {
    const s = useShortcuts.getState()
    s.add('add-scene', 'Alt+J')
    s.remove('palette', 'Mod+P')
    s.reset('add-scene')
    expect(useShortcuts.getState().overrides['add-scene']).toBeUndefined()
    expect(useShortcuts.getState().overrides['palette']).toEqual(['Mod+K'])
    s.resetAll()
    expect(useShortcuts.getState().overrides).toEqual({})
  })

  it('un raccourci retiré peut être repris par une autre action', () => {
    const s = useShortcuts.getState()
    s.remove('palette', 'Mod+P')
    expect(s.add('add-scene', 'Mod+P')).toEqual({ ok: true })
  })
})
