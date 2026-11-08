import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'

/** Une scène (hors corbeille) est-elle sélectionnée ? Condition pour écrire sans distraction. */
export function hasSceneToWrite(): boolean {
  const { nodes, selectedNodeId } = useProjectStore.getState()
  return nodes.some((n) => n.id === selectedNodeId && n.kind === 'scene' && !n.trashed)
}

/** Entre dans le mode sans distraction : il faut un projet ouvert et une scène sélectionnée. */
export function enterFocusMode(): boolean {
  const ui = useUiStore.getState()
  if (ui.view !== 'workspace') return false
  if (!hasSceneToWrite()) {
    useProjectStore.getState().showNotice('notices.focusNeedsScene')
    return false
  }
  ui.setSection('cartable')
  useCartableStore.getState().setView('write')
  ui.setFocusMode(true)
  return true
}

export function exitFocusMode(): void {
  useUiStore.getState().setFocusMode(false)
}

/** Bascule le mode sans distraction (F11, palette, bouton). */
export function toggleFocusMode(): void {
  if (useUiStore.getState().focusMode) exitFocusMode()
  else enterFocusMode()
}
