import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { computePlanStats } from '@shared/stats-engine'
import type { TextScope } from '@shared/stats'
import { formatNumber } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { useStatsStore } from '@renderer/store/stats-store'

function Figure({
  label,
  value,
  hint,
  testId
}: {
  label: string
  value: string
  hint?: string
  testId: string
}): React.JSX.Element {
  return (
    <div className="kpi" data-testid={testId}>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value kpi__value--sm">{value}</span>
      {hint && <span className="kpi__sub">{hint}</span>}
    </div>
  )
}

function scopeValue(scope: TextScope): string {
  return scope.kind === 'project' ? 'project' : String(scope.id)
}

/** Barres horizontales classées, d'une seule teinte : mots les plus fréquents. */
function RankedBars({
  rows,
  testId
}: {
  rows: readonly { key: string; label: string; value: number }[]
  testId: string
}): React.JSX.Element {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ol className="ranked" data-testid={testId}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="ranked__label">{r.label}</span>
          <span className="ranked__track" aria-hidden="true">
            <span className="ranked__bar" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="ranked__value">{formatNumber(r.value)}</span>
        </li>
      ))}
    </ol>
  )
}

function readingText(
  minutes: number,
  t: (key: string, o?: Record<string, unknown>) => string
): string {
  if (minutes < 90) return t('stats.text.minutes', { value: minutes })
  return t('stats.text.hours', {
    value: new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(minutes / 60)
  })
}

/** Statistiques du texte : compteurs, phrases, mots fréquents, échos et expressions répétées. */
export function TextView(): React.JSX.Element {
  const { t } = useTranslation()
  const nodes = useProjectStore((s) => s.nodes)
  const statuses = useProjectStore((s) => s.statuses)
  const scope = useStatsStore((s) => s.textScope)
  const text = useStatsStore((s) => s.text)
  const loading = useStatsStore((s) => s.textLoading)
  const showRepeats = useStatsStore((s) => s.showRepeats)
  const setScope = useStatsStore((s) => s.setTextScope)
  const loadText = useStatsStore((s) => s.loadText)
  const setShowRepeats = useStatsStore((s) => s.setShowRepeats)

  const options = useMemo(() => computePlanStats(nodes, statuses, '').rows, [nodes, statuses])

  // Si l'élément choisi a disparu (corbeille, suppression), on revient au manuscrit entier.
  const scopeExists = scope.kind === 'project' || options.some((r) => r.id === scope.id)
  useEffect(() => {
    if (!scopeExists) setScope({ kind: 'project' })
  }, [scopeExists, setScope])

  useEffect(() => {
    if (scopeExists) void loadText()
  }, [scope, scopeExists, loadText])

  return (
    <div className="stats-view" data-testid="stats-text">
      <section className="stat-card" aria-label={t('stats.views.text')}>
        <div className="stat-toolbar">
          <label className="stat-toolbar__field">
            <span>{t('stats.text.scope')}</span>
            <select
              className="field__input"
              value={scopeValue(scope)}
              onChange={(e) =>
                setScope(
                  e.target.value === 'project'
                    ? { kind: 'project' }
                    : { kind: 'node', id: Number(e.target.value) }
                )
              }
              data-testid="text-scope"
            >
              <option value="project">{t('stats.text.project')}</option>
              {options.map((r) => (
                <option key={r.id} value={r.id}>
                  {'  '.repeat(r.depth)}
                  {r.title.trim() === '' ? t('stats.plan.untitled') : r.title}
                </option>
              ))}
            </select>
          </label>
          <label className="stat-toolbar__check">
            <input
              type="checkbox"
              checked={showRepeats}
              onChange={(e) => setShowRepeats(e.target.checked)}
              data-testid="show-repeats"
            />
            {t('stats.text.showRepeats')}
          </label>
        </div>

        {text === null ? (
          <p className="stat-empty">{t('stats.text.loading')}</p>
        ) : text.words === 0 ? (
          <p className="stat-empty" data-testid="text-empty">
            {t('stats.text.empty')}
          </p>
        ) : (
          <div className={loading ? 'is-loading' : undefined}>
            {text.truncated && <p className="stat-note">{t('stats.text.truncated')}</p>}
            <div className="kpis kpis--figures" data-testid="text-figures">
              <Figure
                testId="fig-words"
                label={t('stats.text.figures.words')}
                value={formatNumber(text.words)}
              />
              <Figure
                testId="fig-chars"
                label={t('stats.text.figures.chars')}
                value={formatNumber(text.chars)}
                hint={`${formatNumber(text.charsNoSpaces)} ${t('stats.text.figures.charsNoSpaces').toLowerCase()}`}
              />
              <Figure
                testId="fig-sentences"
                label={t('stats.text.figures.sentences')}
                value={formatNumber(text.sentences)}
                hint={`${formatNumber(text.paragraphs)} ${t('stats.text.figures.paragraphs').toLowerCase()}`}
              />
              <Figure
                testId="fig-average"
                label={t('stats.text.figures.averageSentence')}
                value={t('stats.text.wordsUnit', {
                  value: new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(
                    text.averageSentenceWords
                  )
                })}
                hint={`${t('stats.text.figures.longestSentence')} : ${formatNumber(text.longestSentenceWords)}`}
              />
              <Figure
                testId="fig-vocabulary"
                label={t('stats.text.figures.vocabulary')}
                value={`${Math.round(text.vocabularyRatio * 100)} %`}
                hint={t('stats.text.vocabularyHint')}
              />
              <Figure
                testId="fig-reading"
                label={t('stats.text.figures.reading')}
                value={readingText(text.readingMinutes, t)}
              />
            </div>

            <div className="stat-columns">
              <section aria-label={t('stats.text.frequentTitle')}>
                <h3 className="stat-card__title">{t('stats.text.frequentTitle')}</h3>
                <p className="stat-card__sub">{t('stats.text.frequentHint')}</p>
                {text.frequentWords.length === 0 ? (
                  <p className="stat-empty">{t('stats.text.frequentEmpty')}</p>
                ) : (
                  <RankedBars
                    testId="frequent-words"
                    rows={text.frequentWords.map((w) => ({
                      key: w.word,
                      label: w.word,
                      value: w.count
                    }))}
                  />
                )}
              </section>

              {showRepeats && (
                <section aria-label={t('stats.text.repeatsTitle')} data-testid="repeats">
                  <h3 className="stat-card__title">{t('stats.text.echoTitle')}</h3>
                  <p className="stat-card__sub">{t('stats.text.echoHint')}</p>
                  {text.echoes.length === 0 ? (
                    <p className="stat-empty">{t('stats.text.repeatsEmpty')}</p>
                  ) : (
                    <ul className="plain-list" data-testid="echoes">
                      {text.echoes.map((e) => (
                        <li key={e.word}>
                          <strong>{e.word}</strong>
                          <span>{t('stats.text.echoRow', { pairs: e.pairs, count: e.count })}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <h3 className="stat-card__title stat-card__title--gap">
                    {t('stats.text.phraseTitle')}
                  </h3>
                  <p className="stat-card__sub">{t('stats.text.phraseHint')}</p>
                  {text.phrases.length === 0 ? (
                    <p className="stat-empty">{t('stats.text.repeatsEmpty')}</p>
                  ) : (
                    <ul className="plain-list" data-testid="phrases">
                      {text.phrases.map((p) => (
                        <li key={p.phrase}>
                          <strong>{p.phrase}</strong>
                          <span>{t('stats.text.phraseRow', { count: p.count })}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
