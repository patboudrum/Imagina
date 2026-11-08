import { useTranslation } from 'react-i18next'
import { SceneEditor } from '@renderer/features/editor/SceneEditor'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useReferenceStore } from '@renderer/store/reference-store'
import { useUiStore } from '@renderer/store/ui-store'
import { ReferencePanel } from '@renderer/features/research/ReferencePanel'
import { Corkboard } from './Corkboard'
import { LabelManagers } from './LabelManagers'
import { ManuscriptView } from './ManuscriptView'
import { OutlineTable } from './OutlineTable'
import { SECTION_ICONS } from '@renderer/features/workspace/sections'
import './cartable.css'

/** Zone centrale du Cartable : éditeur de scène, cartes, tableau du plan ou manuscrit continu. */
export function CartableStage(): React.JSX.Element {
  const { t } = useTranslation()
  const view = useCartableStore((s) => s.view)
  const selected = useProjectStore((s) =>
    s.nodes.find((n) => n.id === s.selectedNodeId && !n.trashed)
  )
  const revision = useProjectStore((s) => s.editorRevision)
  const focusMode = useUiStore((s) => s.focusMode)
  // Le panneau de référence se masque en mode sans distraction (son état est conservé).
  const referenceOpen = useReferenceStore((s) => s.open) && view === 'write' && !focusMode
  const Icon = SECTION_ICONS.cartable

  let content: React.JSX.Element
  if (view === 'cards') content = <Corkboard />
  else if (view === 'outline') content = <OutlineTable />
  else if (view === 'manuscript') content = <ManuscriptView />
  else if (selected?.kind === 'scene') {
    // La clé change aussi quand le texte est modifié hors de l'éditeur (restauration, fusion…).
    content = <SceneEditor key={`${selected.id}-${revision}`} nodeId={selected.id} />
  } else {
    content = (
      <div className="empty-state">
        <Icon size={44} strokeWidth={1.25} aria-hidden="true" />
        <h2 className="empty-state__title">{t('sections.cartable.emptyTitle')}</h2>
        <p className="empty-state__text">{t('outline.stageHint')}</p>
      </div>
    )
  }

  // Le conteneur est toujours le même : ouvrir le panneau de référence ne remonte pas l'éditeur.
  return (
    <>
      <div className="cartable-split">
        <div className="cartable-split__main">{content}</div>
        {referenceOpen && <ReferencePanel />}
      </div>
      <LabelManagers />
    </>
  )
}
