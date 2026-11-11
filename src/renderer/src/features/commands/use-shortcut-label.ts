import { formatCombo, isShortcutId, type ShortcutId } from '@renderer/lib/shortcuts'
import { bindingsOf, useShortcuts } from '@renderer/store/shortcuts-store'

/** Premier raccourci actuel d'une action, écrit pour l'affichage (« Ctrl+Maj+F »), ou null s'il n'y en a pas. */
export function useShortcutLabel(id: ShortcutId): string | null {
  const first = useShortcuts((s) => bindingsOf(s)[id][0])
  return first ? formatCombo(first) : null
}

/** Même chose pour un identifiant de commande quelconque (null si la commande n'a pas de raccourci possible). */
export function useCommandShortcut(commandId: string): string | null {
  const first = useShortcuts((s) =>
    isShortcutId(commandId) ? bindingsOf(s)[commandId][0] : undefined
  )
  return first ? formatCombo(first) : null
}

/** « Libellé (Ctrl+K) » ou le libellé seul. */
export function withShortcut(label: string, shortcut: string | null): string {
  return shortcut ? `${label} (${shortcut})` : label
}
