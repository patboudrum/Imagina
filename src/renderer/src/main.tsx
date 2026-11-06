import '@fontsource-variable/inter'
import '@fontsource-variable/literata'
import '@renderer/design-system/tokens.css'
import '@renderer/design-system/themes.css'
import '@renderer/design-system/base.css'
import '@renderer/i18n'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
