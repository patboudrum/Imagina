import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const { version } = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { version: string }

// Trois cibles : processus principal, preload, interface (renderer).
export default defineConfig({
  main: {
    resolve: { alias: { '@shared': resolve('src/shared') } },
    // Version de l'application : `app.getVersion()` donnerait celle d'Electron hors paquet.
    define: { __APP_VERSION__: JSON.stringify(version) },
    build: {
      // `node:sqlite` (SQLite intégré à Node/Electron) n'est pas listé dans builtinModules.
      rollupOptions: { external: ['node:sqlite'] }
    }
  },
  preload: {
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react()]
  }
})
