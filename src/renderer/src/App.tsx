import { useEffect } from 'react'
import { CommandPalette } from '@renderer/features/commands/CommandPalette'
import { HomeScreen } from '@renderer/features/home/HomeScreen'
import { Workspace } from '@renderer/features/workspace/Workspace'
import { flushAll } from '@renderer/lib/flush-registry'
import { useTheme } from '@renderer/lib/use-theme'
import { useProjectStore } from '@renderer/store/project-store'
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

  // Raccourcis globaux : palette de commandes (Ctrl/Cmd + K ou P).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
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
