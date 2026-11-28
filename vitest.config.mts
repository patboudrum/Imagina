import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  test: {
    environment: 'jsdom',
    globals: false,
    // Beaucoup de tests écrivent des bases SQLite en synchronous=FULL (un fsync par transaction) :
    // sous Windows et avec un fichier de test par processus, 5 s (défaut) est trop juste.
    testTimeout: 30_000,
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts']
  }
})
