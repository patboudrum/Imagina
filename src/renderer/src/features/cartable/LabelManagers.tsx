import { useProjectStore } from '@renderer/store/project-store'
import { useCartableStore } from '@renderer/store/cartable-store'
import { LabelManager } from './LabelManager'

/** Boîtes de dialogue de gestion des statuts et des étiquettes (ouvertes depuis l'inspecteur ou la palette). */
export function LabelManagers(): React.JSX.Element {
  const statuses = useProjectStore((s) => s.statuses)
  const tags = useProjectStore((s) => s.tags)
  const nodes = useProjectStore((s) => s.nodes)
  const createStatus = useProjectStore((s) => s.createStatus)
  const updateStatus = useProjectStore((s) => s.updateStatus)
  const removeStatus = useProjectStore((s) => s.removeStatus)
  const reorderStatuses = useProjectStore((s) => s.reorderStatuses)
  const createTag = useProjectStore((s) => s.createTag)
  const updateTag = useProjectStore((s) => s.updateTag)
  const removeTag = useProjectStore((s) => s.removeTag)
  const statusOpen = useCartableStore((s) => s.statusManagerOpen)
  const tagOpen = useCartableStore((s) => s.tagManagerOpen)
  const setStatusOpen = useCartableStore((s) => s.setStatusManagerOpen)
  const setTagOpen = useCartableStore((s) => s.setTagManagerOpen)

  return (
    <>
      {statusOpen && (
        <LabelManager
          prefix="statusManager"
          items={statuses}
          usage={(id) => nodes.filter((n) => !n.trashed && n.statusId === id).length}
          onCreate={createStatus}
          onUpdate={updateStatus}
          onRemove={removeStatus}
          onReorder={reorderStatuses}
          onClose={() => setStatusOpen(false)}
        />
      )}
      {tagOpen && (
        <LabelManager
          prefix="tagManager"
          items={tags}
          usage={(id) => nodes.filter((n) => !n.trashed && n.tagIds.includes(id)).length}
          onCreate={createTag}
          onUpdate={updateTag}
          onRemove={removeTag}
          onClose={() => setTagOpen(false)}
        />
      )}
    </>
  )
}
