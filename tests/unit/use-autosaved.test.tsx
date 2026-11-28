import { useLayoutEffect } from 'react'
import { render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useAutosaved } from '../../src/renderer/src/features/world/use-autosaved'

/**
 * Une saisie reçue avant l'exécution des effets passifs du composant (par exemple un évènement
 * arrivé juste après l'affichage, ou un test qui agit dès que l'élément apparaît) ne doit pas
 * disparaître en silence : `useLayoutEffect` s'exécute avant les effets passifs, il reproduit
 * exactement cette situation.
 */
function EarlyInput({ save }: { save: (text: string) => Promise<void> }): null {
  const { schedule, flush } = useAutosaved<string>('fiche-1', save)
  useLayoutEffect(() => {
    schedule('saisie très précoce')
    void flush()
    // Une seule fois, au montage.
  }, [])
  return null
}

describe('useAutosaved', () => {
  it('n’ignore pas une saisie reçue avant le premier effet', async () => {
    const save = vi.fn(async () => undefined)
    render(<EarlyInput save={save} />)
    await waitFor(() => expect(save).toHaveBeenCalledWith('saisie très précoce'))
    expect(save).toHaveBeenCalledTimes(1)
  })
})
