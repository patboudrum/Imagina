import { useEffect } from 'react'
import { exitFocusMode } from '@renderer/features/focus/focus-actions'
import { actionFor, eventToCombo } from '@renderer/lib/shortcuts'
import { bindingsOf, useShortcuts } from '@renderer/store/shortcuts-store'
import { useUiStore } from '@renderer/store/ui-store'
import { runShortcut } from './shortcut-actions'

/**
 * Raccourcis clavier globaux de l'espace de travail (personnalisables dans les Paramètres).
 * Échap (sortie du mode sans distraction) n'est pas personnalisable.
 */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (useUiStore.getState().view !== 'workspace') return
      // Un raccourci en cours d'enregistrement (Paramètres) ne doit rien déclencher.
      if (useShortcuts.getState().recording) return

      // Échap : sortir du mode sans distraction, sauf si l'Échap sert à fermer autre chose (palette,
      // fenêtre, menu, suggestions @, réglages) — ceux-là le traitent eux-mêmes. On ne peut pas se
      // fier à `defaultPrevented` : ProseMirror empêche toujours l'action par défaut d'Échap.
      if (e.key === 'Escape' && useUiStore.getState().focusMode) {
        const inOverlay =
          (e.target instanceof Element && e.target.closest('[role="dialog"]') !== null) ||
          document.querySelector('[role="menu"], .mention-menu') !== null
        if (!inOverlay && !useUiStore.getState().paletteOpen) {
          e.preventDefault()
          exitFocusMode()
        }
        return
      }

      const combo = eventToCombo(e)
      if (combo === null) return
      const id = actionFor(bindingsOf(useShortcuts.getState()), combo)
      if (id === null) return
      // Une touche maintenue enfoncée ne relance pas l'action (sauf F3, fait pour répéter).
      if (e.repeat && id !== 'search-next' && id !== 'search-previous') {
        e.preventDefault()
        return
      }
      if (runShortcut(id)) e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
