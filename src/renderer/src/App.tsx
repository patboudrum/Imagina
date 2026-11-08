import { useEffect } from 'react'
import { CommandPalette } from '@renderer/features/commands/CommandPalette'
import { HomeScreen } from '@renderer/features/home/HomeScreen'
import { Workspace } from '@renderer/features/workspace/Workspace'
import { flushAll } from '@renderer/lib/flush-registry'
import { useTheme } from '@renderer/lib/use-theme'
import { stepHit } from '@renderer/features/search/search-actions'
import { exitFocusMode, toggleFocusMode } from '@renderer/features/focus/focus-actions'
import { getCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { useProjectStore } from '@renderer/store/project-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useUiStore } from '@renderer/store/ui-store'

export function App(): React.JSX.Element {
  useTheme()
  const view = useUiStore((s) => s.view)

  // Retrouve un projet déjà ouvert (rechargement de l'interface) et prépare la fermeture sûre :
  // avant de fermer la fenêtre, le processus principal demande d'enregistrer le texte en attente.
  useEffect(() => {
    void useProjectStore.getState().restoreSession()
    return window.imagina?.onFlushRequest(flushAll)
  }, [])

  // Raccourcis globaux : palette de commandes (Ctrl/Cmd + K ou P), recherche (Ctrl/Cmd + Maj + F),
  // occurrence suivante / précédente (F3 / Maj + F3).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (useUiStore.getState().view !== 'workspace') return
      // F11 : entrer dans le mode sans distraction / en sortir.
      if (e.key === 'F11' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        toggleFocusMode()
        return
      }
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
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        const { from, to } = getCurrentEditor()?.state.selection ?? { from: 0, to: 0 }
        const selected =
          from < to ? (getCurrentEditor()?.state.doc.textBetween(from, to, ' ').trim() ?? '') : ''
        const search = useSearchStore.getState()
        search.openPanel(selected !== '' && selected.length <= 200 ? { text: selected } : {})
        return
      }
      if (e.key === 'F3' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (stepHit(e.shiftKey ? -1 : 1)) e.preventDefault()
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const key = e.key.toLowerCase()
        if (key === 'k' || key === 'p') {
          e.preventDefault()
          const { view: v, paletteOpen, openPalette, closePalette } = useUiStore.getState()
          if (v !== 'workspace') return
          if (paletteOpen) closePalette()
          else openPalette()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      {view === 'home' ? <HomeScreen /> : <Workspace />}
      <CommandPalette />
    </>
  )
}
