import { useCartableStore } from '@renderer/store/cartable-store'
import { useReferenceStore } from '@renderer/store/reference-store'
import { useUiStore } from '@renderer/store/ui-store'

/** Affiche un document à côté de l'éditeur de scène (retour au Cartable en mode « Écrire »). */
export function showInEditor(itemId: number): void {
  useCartableStore.getState().setView('write')
  useUiStore.getState().setSection('cartable')
  useReferenceStore.getState().pin(itemId)
}
