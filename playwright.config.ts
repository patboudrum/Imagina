import { defineConfig } from '@playwright/test'

// Tests e2e : lancent l'application Electron construite (npm run build).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: 0,
  // En intégration continue, `github` publie chaque échec en annotation (lisible sans connexion
  // via l'API, en plus de la page du run).
  reporter: process.env['CI'] ? [['list'], ['github']] : 'list'
})
