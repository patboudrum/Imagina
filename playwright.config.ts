import { defineConfig } from '@playwright/test'

// Tests e2e : lancent l'application Electron construite (npm run build).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: 0,
  reporter: 'list'
})
