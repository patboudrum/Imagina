import type { TFunction } from 'i18next'
import { getCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { stepHit } from '@renderer/features/search/search-actions'
import i18n from '@renderer/i18n'
import type { ShortcutId } from '@renderer/lib/shortcuts'
import { useSearchStore } from '@renderer/store/search-store'
import { useUiStore } from '@renderer/store/ui-store'
import { buildCommands } from './commands'

/**
 * Actions dont le déclenchement n'est pas simplement « lancer la commande du même nom ».
 * Retourne faux quand rien ne s'est passé (la touche garde alors son effet normal).
 */
const CUSTOM: Partial<Record<ShortcutId, () => boolean>> = {
  palette: () => {
    const { paletteOpen, openPalette, closePalette } = useUiStore.getState()
    if (paletteOpen) closePalette()
    else openPalette()
    return true
  },
  // Ouvre la recherche en reprenant le texte sélectionné.
  'search-project': () => {
    const { from, to } = getCurrentEditor()?.state.selection ?? { from: 0, to: 0 }
    const selected =
      from < to ? (getCurrentEditor()?.state.doc.textBetween(from, to, ' ').trim() ?? '') : ''
    useSearchStore
      .getState()
      .openPanel(selected !== '' && selected.length <= 200 ? { text: selected } : {})
    return true
  },
  // F3 sans recherche en cours ne fait rien (et ne bloque pas la touche).
  'search-next': () => stepHit(1),
  'search-previous': () => stepHit(-1)
}

/** Libellé affiché dans les Paramètres : celui de la commande de la palette. */
export function shortcutLabel(id: ShortcutId, t: TFunction): string {
  if (id === 'palette') return t('palette.open')
  return buildCommands(t).find((c) => c.id === id)?.label ?? id
}

/** Déclenche l'action ; vrai si elle a été exécutée. */
export function runShortcut(id: ShortcutId): boolean {
  const custom = CUSTOM[id]
  if (custom) return custom()
  const command = buildCommands(i18n.t.bind(i18n)).find((c) => c.id === id)
  if (!command) return false
  command.run()
  return true
}
