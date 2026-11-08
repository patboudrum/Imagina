import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LIMITS } from '@shared/validation'
import type { EntitySummary, WorldCategory } from '@shared/world'
import { api, unwrap } from '@renderer/lib/api'
import { distinctValues } from '@renderer/lib/node-filter'
import { GoalsPanel } from '@renderer/features/editor/GoalsPanel'
import { GrammarPanel } from '@renderer/features/editor/GrammarPanel'
import { useCartableStore } from '@renderer/store/cartable-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useWorldStore } from '@renderer/store/world-store'
import { ScenePresencePanel } from '@renderer/features/world/ScenePresencePanel'
import { LinkedResearch } from '@renderer/features/research/LinkedResearch'
import { MetaField } from './MetaField'
import { SnapshotsPanel } from './SnapshotsPanel'

/** Noms des fiches actives d'un type de catégorie. */
function namesOfKind(
  entities: readonly EntitySummary[],
  categories: readonly WorldCategory[],
  kind: WorldCategory['kind']
): string[] {
  const ids = new Set(categories.filter((c) => c.kind === kind).map((c) => c.id))
  return entities.filter((e) => ids.has(e.categoryId) && !e.trashed).map((e) => e.name)
}

function mergeSuggestions(used: readonly string[], names: readonly string[]): string[] {
  return [...new Set([...used, ...names])]
}

/** Notes de l'élément sélectionné (hors liste légère du plan : chargées à la demande). */
function NotesField({ nodeId }: { nodeId: number }): React.JSX.Element {
  const { t } = useTranslation()
  const revision = useProjectStore((s) => s.editorRevision)
  const key = `${nodeId}-${revision}`
  const [loaded, setLoaded] = useState<{ key: string; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    void api()
      .nodes.getNotes(nodeId)
      .then((result) => {
        if (!cancelled) setLoaded({ key, text: unwrap(result) })
      })
      .catch(() => {
        // Notes illisibles : on n'affiche pas de champ vide modifiable (il écraserait les notes).
        if (!cancelled) setLoaded({ key, text: '' })
      })
    return () => {
      cancelled = true
    }
  }, [nodeId, key])

  // Tant que les notes de cet élément ne sont pas lues, on n'affiche pas de champ vide
  // modifiable : une saisie y écraserait les notes réelles.
  if (loaded?.key !== key) return <p className="panel-empty">{t('inspector.loadingNotes')}</p>
  return (
    <MetaField
      key={key}
      nodeId={nodeId}
      field="notes"
      value={loaded.text}
      label={t('inspector.notes')}
      multiline
      rows={4}
      maxLength={LIMITS.nodeNotes}
      testId="meta-notes"
    />
  )
}

/** Fiche de l'élément sélectionné : statut, étiquettes, point de vue, lieu, date, synopsis, notes. */
function SheetSection(): React.JSX.Element | null {
  const { t } = useTranslation()
  const node = useProjectStore((s) => s.nodes.find((n) => n.id === s.selectedNodeId))
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const tags = useProjectStore((s) => s.tags)
  const updateNodeMeta = useProjectStore((s) => s.updateNodeMeta)
  const setNodeTags = useProjectStore((s) => s.setNodeTags)
  const setStatusManagerOpen = useCartableStore((s) => s.setStatusManagerOpen)
  const setTagManagerOpen = useCartableStore((s) => s.setTagManagerOpen)
  const worldEntities = useWorldStore((s) => s.entities)
  const worldCategories = useWorldStore((s) => s.categories)
  // Point de vue et lieu : valeurs déjà utilisées + noms des fiches du Monde.
  const povs = useMemo(
    () =>
      mergeSuggestions(
        distinctValues(nodes, 'pov'),
        namesOfKind(worldEntities, worldCategories, 'character')
      ),
    [nodes, worldEntities, worldCategories]
  )
  const locations = useMemo(
    () =>
      mergeSuggestions(
        distinctValues(nodes, 'location'),
        namesOfKind(worldEntities, worldCategories, 'place')
      ),
    [nodes, worldEntities, worldCategories]
  )

  if (!node) return <p className="panel-empty">{t('inspector.noSelection')}</p>

  const toggleTag = (tagId: number): void => {
    const next = node.tagIds.includes(tagId)
      ? node.tagIds.filter((id) => id !== tagId)
      : [...node.tagIds, tagId]
    void setNodeTags(node.id, next)
  }

  return (
    <div className="sheet" data-testid="node-sheet">
      <p className="sheet__kind">
        {t(`outline.kind.${node.kind}`)} · {node.title || t('outline.untitled')}
      </p>

      <div className="field">
        <div className="field__head">
          <label className="field__label" htmlFor="sheet-status">
            {t('inspector.status')}
          </label>
          <button
            type="button"
            className="link-btn"
            onClick={() => setStatusManagerOpen(true)}
            data-testid="manage-statuses"
          >
            {t('common.manage')}
          </button>
        </div>
        <select
          id="sheet-status"
          className="field__input"
          value={node.statusId ?? ''}
          data-testid="sheet-status"
          onChange={(e) =>
            void updateNodeMeta(node.id, {
              statusId: e.target.value === '' ? null : Number(e.target.value)
            }).catch(() => undefined)
          }
        >
          <option value="">{t('outline.noStatus')}</option>
          {statuses.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <div className="field__head">
          <span className="field__label" id="sheet-tags-label">
            {t('inspector.tags')}
          </span>
          <button
            type="button"
            className="link-btn"
            onClick={() => setTagManagerOpen(true)}
            data-testid="manage-tags"
          >
            {t('common.manage')}
          </button>
        </div>
        {tags.length === 0 ? (
          <p className="panel-empty">{t('inspector.noTags')}</p>
        ) : (
          <div className="chips" role="group" aria-labelledby="sheet-tags-label">
            {tags.map((tag) => {
              const on = node.tagIds.includes(tag.id)
              return (
                <button
                  key={tag.id}
                  type="button"
                  className={`chip${on ? ' chip--on' : ''}`}
                  aria-pressed={on}
                  data-testid={`sheet-tag-${tag.id}`}
                  onClick={() => toggleTag(tag.id)}
                >
                  <span className="color-dot" style={{ background: tag.color }} />
                  {tag.name}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {node.kind !== 'part' && (
        <>
          <MetaField
            key={`pov-${node.id}`}
            nodeId={node.id}
            field="pov"
            value={node.pov}
            label={t('inspector.pov')}
            maxLength={LIMITS.nodeMeta}
            suggestions={povs}
            testId="meta-pov"
          />
          <MetaField
            key={`loc-${node.id}`}
            nodeId={node.id}
            field="location"
            value={node.location}
            label={t('inspector.location')}
            maxLength={LIMITS.nodeMeta}
            suggestions={locations}
            testId="meta-location"
          />
          <MetaField
            key={`date-${node.id}`}
            nodeId={node.id}
            field="storyDate"
            value={node.storyDate}
            label={t('inspector.storyDate')}
            maxLength={LIMITS.nodeMeta}
            testId="meta-date"
          />
        </>
      )}

      <MetaField
        key={`syn-${node.id}`}
        nodeId={node.id}
        field="synopsis"
        value={node.synopsis}
        label={t('inspector.synopsis')}
        multiline
        rows={3}
        maxLength={LIMITS.nodeSynopsis}
        testId="meta-synopsis"
      />
      <NotesField key={`notes-${node.id}`} nodeId={node.id} />
    </div>
  )
}

/** Inspecteur du Cartable : fiche, objectifs, instantanés. */
export function NodeInspector(): React.JSX.Element {
  const { t } = useTranslation()
  const selectedId = useProjectStore((s) => s.selectedNodeId)
  const isScene = useProjectStore(
    (s) => s.nodes.find((n) => n.id === s.selectedNodeId)?.kind === 'scene'
  )

  return (
    <div className="inspector-sections">
      <details open className="inspector-section">
        <summary className="panel-title">{t('inspector.sheet')}</summary>
        <SheetSection />
      </details>
      <details open className="inspector-section">
        <summary className="panel-title">{t('goals.title')}</summary>
        <GoalsPanel />
      </details>
      {selectedId !== null && isScene && (
        <details open className="inspector-section">
          <summary className="panel-title">{t('world.presence.title')}</summary>
          <ScenePresencePanel key={selectedId} nodeId={selectedId} />
        </details>
      )}
      {selectedId !== null && (
        <details open className="inspector-section">
          <summary className="panel-title">{t('research.linked.title')}</summary>
          <LinkedResearch key={selectedId} kind="node" targetId={selectedId} />
        </details>
      )}
      {selectedId !== null && isScene && (
        <details open className="inspector-section">
          <summary className="panel-title">{t('grammar.panel.title')}</summary>
          <GrammarPanel />
        </details>
      )}
      {selectedId !== null && isScene && (
        <details open className="inspector-section">
          <summary className="panel-title">{t('snapshots.title')}</summary>
          <SnapshotsPanel key={selectedId} />
        </details>
      )}
    </div>
  )
}
