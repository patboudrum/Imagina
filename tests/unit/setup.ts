import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup, configure } from '@testing-library/react'

// Les écrans chargés à la demande (import dynamique) mettent plus d'une seconde à apparaître quand
// toute la suite tourne en parallèle : on élargit l'attente par défaut de findBy / waitFor.
configure({ asyncUtilTimeout: 10_000 })

// jsdom n'implémente pas matchMedia.
// Les tests de la couche de données tournent sans DOM (`@vitest-environment node`).
beforeEach(() => {
  if (typeof window === 'undefined') return
  vi.stubGlobal(
    'matchMedia',
    (query: string): MediaQueryList =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      }) as unknown as MediaQueryList
  )
  localStorage.clear()
})

afterEach(() => {
  cleanup()
})
