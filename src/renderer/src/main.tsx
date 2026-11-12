import '@fontsource-variable/inter'
import '@fontsource-variable/literata'
import '@renderer/design-system/tokens.css'
import '@renderer/design-system/themes.css'
import '@renderer/design-system/base.css'
import '@renderer/styles'
import '@renderer/i18n'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

// Un fichier lâché hors d'une zone prévue à cet effet ne doit jamais être ouvert dans la fenêtre
// (le navigateur remplacerait l'application par le fichier).
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (event) => event.preventDefault())
}

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
