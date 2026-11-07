import type { TFunction } from 'i18next'
import { resolveStep } from '@shared/outline-ops'
import type { MenuItem } from '@renderer/components/ContextMenu'
import { getCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { flushAll } from '@renderer/lib/flush-registry'
import { nextSibling } from '@renderer/lib/outline'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'

/** Sélectionne un élément et bascule en mode « Écrire » (scène) ou le déplie (conteneur). */
export function openNode(id: number): void {
  const project = useProjectStore.getState()
  const cartable = useCartableStore.getState()
  project.selectNode(id)
  const node = project.nodes.find((n) => n.id === id)
  if (node?.kind === 'scene') cartable.setView('write')
}

/**
 * Scinde la scène affichée à la position du curseur : le texte qui précède reste, le texte qui
 * suit devient une nouvelle scène juste après. Retourne faux si aucune scène n'est ouverte.
 */
export async function splitSceneAtCursor(t: TFunction): Promise<boolean> {
  const project = useProjectStore.getState()
  const node = project.nodes.find((n) => n.id === project.selectedNodeId)
  const editor = getCurrentEditor()
  if (!node || node.kind !== 'scene' || !editor) {
    project.showNotice('notices.splitNeedsEditor')
    return false
  }
  const { doc, selection } = editor.state
  const before = JSON.stringify(doc.cut(0, selection.from).toJSON())
  const after = JSON.stringify(doc.cut(selection.from).toJSON())
  // Les modifications en attente sont écrites d'abord : l'instantané « avant scission » est à jour.
  await flushAll()
  await project.splitScene({
    id: node.id,
    beforeJson: before,
    afterJson: after,
    title: t('outline.splitTitle', { title: node.title || t('outline.untitled') })
  })
  return true
}

/** Ouvre la saisie du titre dans l'arborescence. */
export function startRename(id: number): void {
  useCartableStore.getState().startRename(id)
}

/** Éléments du menu contextuel d'un élément du plan (arborescence, cartes, tableau). */
export function buildNodeMenu(t: TFunction, id: number): MenuItem[] {
  const project = useProjectStore.getState()
  const node = project.nodes.find((n) => n.id === id)
  if (!node) return []
  const can = (direction: Parameters<typeof resolveStep>[2]): boolean =>
    resolveStep(project.nodes, id, direction) !== null
  const next = nextSibling(project.nodes, id)
  const canMerge = next !== undefined && next.kind === node.kind
  const isContainer = node.kind !== 'scene'
  const editorOpen = node.kind === 'scene' && project.selectedNodeId === id && getCurrentEditor()

  const items: MenuItem[] = []
  if (node.kind === 'scene') {
    items.push({ id: 'open', label: t('outline.open'), onSelect: () => openNode(id) })
  }
  items.push({ id: 'rename', label: t('outline.rename'), onSelect: () => startRename(id) })
  if (node.kind === 'part') {
    items.push({
      id: 'add-chapter',
      label: t('outline.addChapterInside'),
      onSelect: () => {
        project.selectNode(id)
        void project.createNode('chapter')
      }
    })
  }
  if (node.kind === 'chapter') {
    items.push({
      id: 'add-scene',
      label: t('outline.addSceneInside'),
      onSelect: () => {
        project.selectNode(id)
        void project.createNode('scene')
      }
    })
  }
  items.push({
    id: 'duplicate',
    label: t('outline.duplicate'),
    onSelect: () => void project.duplicateNode(id)
  })
  items.push(
    {
      id: 'up',
      label: t('outline.moveUp'),
      disabled: !can('up'),
      separatorBefore: true,
      onSelect: () => void project.stepNode(id, 'up')
    },
    {
      id: 'down',
      label: t('outline.moveDown'),
      disabled: !can('down'),
      onSelect: () => void project.stepNode(id, 'down')
    },
    {
      id: 'indent',
      label: t('outline.indent'),
      disabled: !can('indent'),
      onSelect: () => void project.stepNode(id, 'indent')
    },
    {
      id: 'outdent',
      label: t('outline.outdent'),
      disabled: !can('outdent'),
      onSelect: () => void project.stepNode(id, 'outdent')
    }
  )
  items.push({
    id: 'merge',
    label: t('outline.mergeNext'),
    disabled: !canMerge,
    separatorBefore: true,
    onSelect: () => void project.mergeWithNext(id)
  })
  if (!isContainer) {
    items.push({
      id: 'split',
      label: t('outline.splitHere'),
      disabled: !editorOpen,
      onSelect: () => void splitSceneAtCursor(t)
    })
  }
  items.push({
    id: 'status-none',
    label: t('outline.noStatus'),
    checked: node.statusId === null,
    separatorBefore: true,
    onSelect: () => void project.updateNodeMeta(id, { statusId: null }).catch(() => undefined)
  })
  for (const status of project.statuses) {
    items.push({
      id: `status-${status.id}`,
      label: status.name,
      color: status.color,
      checked: node.statusId === status.id,
      onSelect: () =>
        void project.updateNodeMeta(id, { statusId: status.id }).catch(() => undefined)
    })
  }
  items.push({
    id: 'trash',
    label: t('outline.trash'),
    danger: true,
    separatorBefore: true,
    onSelect: () => void project.trashNode(id)
  })
  return items
}
