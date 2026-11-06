import { beforeEach, describe, expect, it } from 'vitest'
import { useUiStore } from '@renderer/store/ui-store'

describe('ui-store', () => {
  beforeEach(() => {
    useUiStore.setState({ view: 'home', section: 'cartable', paletteOpen: false })
  })

  it('mémorise la section en changeant de vue', () => {
    const s = useUiStore.getState()
    s.enterWorkspace()
    s.setSection('recherche')
    s.closeProject()
    s.enterWorkspace()
    expect(useUiStore.getState().section).toBe('recherche')
  })

  it('ferme la palette en changeant de section', () => {
    const s = useUiStore.getState()
    s.openPalette()
    s.setSection('monde')
    expect(useUiStore.getState().paletteOpen).toBe(false)
  })
})
