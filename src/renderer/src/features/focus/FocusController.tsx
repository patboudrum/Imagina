import { useEffect, useRef } from 'react'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useUiStore } from '@renderer/store/ui-store'
import { useCartableStore } from '@renderer/store/cartable-store'
import { isInEditorText } from './dom'
import { exitFocusMode, hasSceneToWrite } from './focus-actions'
import { soundForKey, TypingSounds } from './typing-sound'

/** Le mode sans distraction a-t-il encore de quoi s'afficher (scène choisie, vue « écrire », Cartable) ? */
function canStay(): boolean {
  return (
    useUiStore.getState().section === 'cartable' &&
    useCartableStore.getState().view === 'write' &&
    hasSceneToWrite()
  )
}

/**
 * Coordonne le mode sans distraction avec le reste de l'application (n'affiche rien) :
 * plein écran de la fenêtre, sortie si la scène disparaît ou si l'on change de vue, sortie
 * quand on demande la recherche, sons de frappe.
 */
export function FocusController(): null {
  const focusMode = useUiStore((s) => s.focusMode)
  const section = useUiStore((s) => s.section)
  const view = useCartableStore((s) => s.view)
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const nodes = useProjectStore((s) => s.nodes)
  const searchOpen = useSearchStore((s) => s.open)
  const fullscreen = useFocusSettings((s) => s.fullscreen)
  const sounds = useFocusSettings((s) => s.sounds)

  // Plein écran : demandé à l'entrée, rétabli à la sortie (et si l'interface disparaît).
  const wantFullScreen = focusMode && fullscreen
  useEffect(() => {
    if (!wantFullScreen) return
    void window.imagina?.setFullScreen(true)
    return () => {
      void window.imagina?.setFullScreen(false)
    }
  }, [wantFullScreen])

  // Le système (ou l'utilisateur) a quitté le plein écran : on quitte aussi le mode.
  useEffect(
    () =>
      window.imagina?.onFullScreenChange((isFullScreen) => {
        if (
          !isFullScreen &&
          useUiStore.getState().focusMode &&
          useFocusSettings.getState().fullscreen
        ) {
          exitFocusMode()
        }
      }),
    []
  )

  // Scène supprimée ou désélectionnée, autre section, autre vue : plus rien à écrire ici.
  useEffect(() => {
    if (focusMode && !canStay()) exitFocusMode()
  }, [focusMode, section, view, selectedId, nodes])

  // Une recherche demandée pendant l'écriture (Ctrl+Maj+F, palette) sort du mode : son panneau y est masqué.
  useEffect(() => {
    if (focusMode && searchOpen) exitFocusMode()
  }, [focusMode, searchOpen])

  // Sons de frappe, uniquement dans le texte et uniquement en mode sans distraction.
  const player = useRef<TypingSounds | null>(null)
  useEffect(() => {
    if (!focusMode || !sounds) return
    const onKey = (e: KeyboardEvent): void => {
      if (!isInEditorText(e.target)) return
      const kind = soundForKey(e)
      if (!kind) return
      player.current ??= new TypingSounds()
      player.current.play(kind)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [focusMode, sounds])

  return null
}
