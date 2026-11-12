import { useTranslation } from 'react-i18next'
import {
  EDITOR_FONTS,
  EDITOR_LIMITS,
  EDITOR_THEMES,
  editorCssVars,
  editorThemeAttr,
  type EditorFont,
  type EditorTheme
} from '@renderer/lib/editor-settings'
import { RangeField } from '@renderer/features/editor/RangeField'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { SettingRow, ToggleRow } from './SettingRow'
import '../editor/editor.css'

/** Éditeur : police, taille, interligne, colonne, retrait, typographie française, avec aperçu. */
export function EditorPage(): React.JSX.Element {
  const { t } = useTranslation()
  const settings = useEditorSettings()
  const L = EDITOR_LIMITS
  return (
    <section className="settings-card" aria-labelledby="settings-editor">
      <h2 id="settings-editor" className="settings-card__title">
        {t('settings.editor.title')}
      </h2>

      <div
        className="settings-preview"
        style={editorCssVars(settings)}
        data-editor-theme={editorThemeAttr(settings)}
        data-testid="settings-preview"
        aria-hidden="true"
      >
        <p>{t('settings.editor.sample')}</p>
      </div>

      <SettingRow label={t('displaySettings.page')} hint={t('displaySettings.pageHint')}>
        <div className="seg" role="group" aria-label={t('displaySettings.page')}>
          {EDITOR_THEMES.map((theme: EditorTheme) => (
            <button
              key={theme}
              type="button"
              className={`seg__btn${settings.theme === theme ? ' seg__btn--on' : ''}`}
              aria-pressed={settings.theme === theme}
              onClick={() => settings.update({ theme })}
              data-testid={`settings-page-${theme}`}
            >
              {t(`displaySettings.pages.${theme}`)}
            </button>
          ))}
        </div>
      </SettingRow>

      <SettingRow htmlFor="set-font" label={t('displaySettings.font')}>
        <select
          id="set-font"
          value={settings.fontFamily}
          data-testid="settings-font"
          onChange={(e) => settings.update({ fontFamily: e.target.value as EditorFont })}
        >
          {EDITOR_FONTS.map((font) => (
            <option key={font} value={font}>
              {t(`displaySettings.fonts.${font}`)}
            </option>
          ))}
        </select>
      </SettingRow>

      <div className="settings-ranges">
        <RangeField
          id="set-size"
          label={t('displaySettings.size')}
          value={settings.fontSize}
          display={`${settings.fontSize} px`}
          limits={L.fontSize}
          onChange={(fontSize) => settings.update({ fontSize })}
        />
        <RangeField
          id="set-line"
          label={t('displaySettings.lineHeight')}
          value={settings.lineHeight}
          display={settings.lineHeight.toFixed(2).replace('.', ',')}
          limits={L.lineHeight}
          onChange={(lineHeight) => settings.update({ lineHeight })}
        />
        <RangeField
          id="set-width"
          label={t('displaySettings.columnWidth')}
          value={settings.columnWidth}
          display={t('displaySettings.chars', { count: settings.columnWidth })}
          limits={L.columnWidth}
          onChange={(columnWidth) => settings.update({ columnWidth })}
        />
        <RangeField
          id="set-indent"
          label={t('displaySettings.indent')}
          value={settings.paragraphIndent}
          display={`${settings.paragraphIndent.toString().replace('.', ',')} em`}
          limits={L.paragraphIndent}
          onChange={(paragraphIndent) => settings.update({ paragraphIndent })}
        />
      </div>

      <ToggleRow
        id="set-typography"
        label={t('displaySettings.frenchTypography')}
        hint={t('displaySettings.frenchTypographyHint')}
        checked={settings.frenchTypography}
        testId="settings-french-typography"
        onChange={(frenchTypography) => settings.update({ frenchTypography })}
      />

      <button type="button" className="btn settings-reset" onClick={settings.reset}>
        {t('displaySettings.reset')}
      </button>
    </section>
  )
}
