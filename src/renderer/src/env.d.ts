/// <reference types="vite/client" />
import type { ImaginaApi } from '@shared/ipc'

declare global {
  interface Window {
    /** Absent hors Electron (tests unitaires). */
    imagina?: ImaginaApi
  }
}

export {}
