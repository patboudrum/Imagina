import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'

/** Ouvre une scène pour l'écrire (depuis le Monde). */
export function goToScene(nodeId: number): void {
  useProjectStore.getState().selectNode(nodeId)
  useCartableStore.getState().setView('write')
  useUiStore.getState().setSection('cartable')
}
