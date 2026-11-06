import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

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
