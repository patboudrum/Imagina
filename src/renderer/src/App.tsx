import { useEffect } from 'react'
import { CommandPalette } from '@renderer/features/commands/CommandPalette'
import { useGlobalShortcuts } from '@renderer/features/commands/use-shortcuts'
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

  // Raccourcis clavier globaux (personnalisables : section Paramètres).
  useGlobalShortcuts()

  return (
    <>
      {view === 'home' ? <HomeScreen /> : <Workspace />}
      <CommandPalette />
    </>
  )
}
