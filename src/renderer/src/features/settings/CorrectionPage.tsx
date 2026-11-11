import { useTranslation } from 'react-i18next'
import { BookA } from 'lucide-react'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useGrammarStore } from '@renderer/store/grammar-store'
import { useProjectStore } from '@renderer/store/project-store'
import { SettingRow, ToggleRow } from './SettingRow'

/** Correction : activation globale et par projet, dictionnaire personnel, règles et catégories. */
export function CorrectionPage(): React.JSX.Element {
  const { t } = useTranslation()
  const enabled = useEditorSettings((s) => s.grammarEnabled)
  const grammar = useGrammarStore()
  const hasProject = useProjectStore((s) => s.project !== null)
  const projectEnabled = grammar.state?.projectEnabled ?? true
  const words = grammar.state?.words.length ?? 0
  return (
    <section className="settings-card" aria-labelledby="settings-correction">
      <h2 id="settings-correction" className="settings-card__title">
        {t('settings.correction.title')}
      </h2>
      <ToggleRow
        id="set-grammar"
        label={t('settings.correction.global')}
        hint={t('settings.correction.globalHint')}
        checked={enabled}
        testId="settings-grammar"
        onChange={(next) => grammar.setGlobalEnabled(next)}
      />
      {hasProject && (
        <ToggleRow
          id="set-grammar-project"
          label={t('settings.correction.project')}
          hint={t('settings.correction.projectHint')}
          checked={projectEnabled}
          disabled={grammar.state === null}
          onChange={(next) => void grammar.setProjectEnabled(next)}
        />
      )}
      {hasProject && (
        <SettingRow
          label={t('settings.correction.dictionary')}
          hint={t('settings.correction.dictionaryHint', { count: words })}
        >
          <button
            type="button"
            className="btn"
            onClick={() => grammar.setDialogOpen(true)}
            data-testid="settings-open-dictionary"
          >
            <BookA size={16} aria-hidden="true" />
            {t('settings.correction.openDictionary')}
          </button>
        </SettingRow>
      )}
      {!hasProject && (
        <p className="settings-card__intro">{t('settings.correction.needsProject')}</p>
      )}
    </section>
  )
}
