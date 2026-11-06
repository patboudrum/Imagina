import { useEffect } from 'react'
import { CommandPalette } from '@renderer/features/commands/CommandPalette'
import { HomeScreen } from '@renderer/features/home/HomeScreen'
import { Workspace } from '@renderer/features/workspace/Workspace'
import { useTheme } from '@renderer/lib/use-theme'
import { useUiStore } from '@renderer/store/ui-store'

export function App(): React.JSX.Element {
  useTheme()
  const view = useUiStore((s) => s.view)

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
