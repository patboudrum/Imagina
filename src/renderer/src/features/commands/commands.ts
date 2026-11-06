import type { TFunction } from 'i18next'
import { SECTION_IDS } from '@shared/sections'
import { useProjectStore } from '@renderer/store/project-store'
import { useUiStore } from '@renderer/store/ui-store'

export interface Command {
  id: string
  label: string
  /** Mots-clés additionnels pour la recherche. */
  keywords?: string
  run: () => void
}

/** Normalise pour une recherche insensible à la casse et aux accents. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/** Filtre : tous les mots de la requête doivent apparaître (ordre libre). */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...commands]
  return commands.filter((c) => {
    const haystack = normalize(`${c.label} ${c.keywords ?? ''}`)
    return words.every((w) => haystack.includes(w))
  })
}

/** Commandes disponibles dans l'espace de travail (enrichies dans les phases suivantes). */
export function buildCommands(t: TFunction): Command[] {
  const ui = useUiStore.getState()
  const project = useProjectStore.getState()
  return [
    ...SECTION_IDS.map((id): Command => ({
      id: `goto-${id}`,
      label: t('palette.goTo', { section: t(`nav.${id}`) }),
      run: () => ui.setSection(id)
    })),
    { id: 'toggle-theme', label: t('palette.toggleTheme'), run: () => ui.cycleTheme() },
    { id: 'toggle-inspector', label: t('panels.toggleInspector'), run: () => ui.toggleInspector() },
    {
      id: 'backup-now',
      label: t('palette.backupNow'),
      keywords: 'sauvegarde backup copie',
      run: () => void project.createBackup()
    },
    { id: 'go-home', label: t('palette.goHome'), run: () => void project.closeProject() }
  ]
}
