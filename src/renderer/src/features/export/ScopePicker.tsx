import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { computePlanStats } from '@shared/stats-engine'
import { formatNumber } from '@renderer/lib/format'
import { useExportStore } from '@renderer/store/export-store'
import { useProjectStore } from '@renderer/store/project-store'
import { checkState, scenesUnder, selectedScenes, withScenes } from './scope'

/** Une case à cocher à trois états (l'état « partiel » n'existe qu'en propriété DOM). */
function TriCheck({
  state,
  label,
  onChange,
  testId
}: {
  state: 'on' | 'off' | 'partial'
  label: string
  onChange: (on: boolean) => void
  testId?: string
}): React.JSX.Element {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'partial'
  }, [state])
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={state === 'on'}
      aria-label={label}
      data-testid={testId}
      onChange={(e) => onChange(e.target.checked)}
    />
  )
}

/** Périmètre : tout le manuscrit, ou une sélection de parties / chapitres / scènes ; filtre par statut. */
export function ScopePicker(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)
  const scope = useExportStore((s) => s.options.scope)
  const statusIds = useExportStore((s) => s.options.statusIds)
  const setScope = useExportStore((s) => s.setScope)
  const setStatusIds = useExportStore((s) => s.setStatusIds)

  const rows = useMemo(() => computePlanStats(nodes, statuses, '').rows, [nodes, statuses])
  const picked = useMemo(() => selectedScenes(nodes, scope), [nodes, scope])
  const current = selectedNodeId !== null ? nodes.find((n) => n.id === selectedNodeId) : undefined
  const canUseCurrent =
    current !== undefined && !current.trashed && scenesUnder(nodes, current.id).length > 0

  const toggleStatus = (id: number, on: boolean): void => {
    const set = new Set(statusIds ?? [])
    if (on) set.add(id)
    else set.delete(id)
    setStatusIds(set.size === 0 ? null : [...set])
  }

  return (
    <div className="export-scope" data-testid="export-scope">
      <div className="export-radios" role="radiogroup" aria-label={t('export.scope.title')}>
        <label className="export-check">
          <input
            type="radio"
            name="export-scope"
            checked={scope.kind === 'all'}
            onChange={() => setScope({ kind: 'all' })}
            data-testid="scope-all"
          />
          <span>{t('export.scope.all')}</span>
        </label>
        <label className="export-check">
          <input
            type="radio"
            name="export-scope"
            checked={scope.kind === 'nodes'}
            onChange={() => setScope({ kind: 'nodes', ids: [...picked] })}
            data-testid="scope-selection"
          />
          <span>{t('export.scope.selection')}</span>
        </label>
      </div>

      {scope.kind === 'nodes' && (
        <>
          <div className="export-scope__tools">
            {canUseCurrent && current && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setScope({ kind: 'nodes', ids: scenesUnder(nodes, current.id) })}
                data-testid="scope-current"
              >
                {t('export.scope.useCurrent', { title: current.title || t('outline.untitled') })}
              </button>
            )}
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setScope({ kind: 'nodes', ids: [] })}
            >
              {t('export.scope.clear')}
            </button>
          </div>
          <ul className="export-tree" aria-label={t('export.scope.treeLabel')}>
            {rows.map((r) => (
              <li key={r.id} style={{ paddingLeft: `${r.depth * 1.1}rem` }}>
                <label className="export-check">
                  <TriCheck
                    state={checkState(nodes, scope, r.id)}
                    label={r.title || t('outline.untitled')}
                    testId={`scope-node-${r.id}`}
                    onChange={(on) =>
                      setScope(withScenes(nodes, scope, scenesUnder(nodes, r.id), on))
                    }
                  />
                  <span className={`export-tree__title export-tree__title--${r.kind}`}>
                    {r.title || t('outline.untitled')}
                  </span>
                  <small>
                    {t('export.units.words', { count: r.words, n: formatNumber(r.words) })}
                  </small>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {statuses.length > 0 && (
        <fieldset className="export-statuses">
          <legend>{t('export.scope.statuses')}</legend>
          <p className="export-hint">{t('export.scope.statusesHint')}</p>
          <div className="export-chips">
            {[
              ...statuses.map((s) => ({ id: s.id, name: s.name })),
              { id: 0, name: t('export.scope.noStatus') }
            ].map((s) => (
              <label key={s.id} className="export-chip">
                <input
                  type="checkbox"
                  checked={statusIds?.includes(s.id) ?? false}
                  onChange={(e) => toggleStatus(s.id, e.target.checked)}
                  data-testid={`scope-status-${s.id}`}
                />
                <span>{s.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  )
}
