import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EDITOR_FONTS, EDITOR_LIMITS, type EditorFont } from '@renderer/lib/editor-settings'
import { useEditorSettings } from '@renderer/store/editor-settings-store'

interface Props {
  onClose: () => void
}

interface RangeProps {
  id: string
  label: string
  value: number
  display: string
  limits: { min: number; max: number; step: number }
  onChange: (value: number) => void
}

function RangeField({
  id,
  label,
  value,
  display,
  limits,
  onChange
}: RangeProps): React.JSX.Element {
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={id}>{display}</output>
    </div>
  )
}

/** Panneau « Affichage » : police, taille, interligne, largeur de colonne, retrait, typographie. */
export function DisplaySettings({ onClose }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const settings = useEditorSettings()
  const ref = useRef<HTMLDivElement>(null)

  // Fermeture : touche Échap ou clic en dehors du panneau.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    const onPointer = (e: MouseEvent): void => {
      const target = e.target as HTMLElement
      if (
        ref.current &&
        !ref.current.contains(target) &&
        !target.closest('[data-testid="tb-display"]')
      ) {
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [onClose])

  const L = EDITOR_LIMITS
  return (
    <div
      ref={ref}
      className="display-settings"
      role="dialog"
      aria-label={t('displaySettings.title')}
      data-testid="display-settings"
    >
      <h3 className="display-settings__title">{t('displaySettings.title')}</h3>

      <div className="field-row">
        <label htmlFor="ed-font">{t('displaySettings.font')}</label>
        <select
          id="ed-font"
          value={settings.fontFamily}
          onChange={(e) => settings.update({ fontFamily: e.target.value as EditorFont })}
        >
          {EDITOR_FONTS.map((font) => (
            <option key={font} value={font}>
              {t(`displaySettings.fonts.${font}`)}
            </option>
          ))}
        </select>
      </div>

      <RangeField
        id="ed-size"
        label={t('displaySettings.size')}
        value={settings.fontSize}
        display={`${settings.fontSize} px`}
        limits={L.fontSize}
        onChange={(fontSize) => settings.update({ fontSize })}
      />
      <RangeField
        id="ed-line"
        label={t('displaySettings.lineHeight')}
        value={settings.lineHeight}
        display={settings.lineHeight.toFixed(2).replace('.', ',')}
        limits={L.lineHeight}
        onChange={(lineHeight) => settings.update({ lineHeight })}
      />
      <RangeField
        id="ed-width"
        label={t('displaySettings.columnWidth')}
        value={settings.columnWidth}
        display={t('displaySettings.chars', { count: settings.columnWidth })}
        limits={L.columnWidth}
        onChange={(columnWidth) => settings.update({ columnWidth })}
      />
      <RangeField
        id="ed-indent"
        label={t('displaySettings.indent')}
        value={settings.paragraphIndent}
        display={`${settings.paragraphIndent.toString().replace('.', ',')} em`}
        limits={L.paragraphIndent}
        onChange={(paragraphIndent) => settings.update({ paragraphIndent })}
      />

      <label className="check-row">
        <input
          type="checkbox"
          checked={settings.frenchTypography}
          data-testid="toggle-french-typography"
          onChange={(e) => settings.update({ frenchTypography: e.target.checked })}
        />
        <span>
          {t('displaySettings.frenchTypography')}
          <small>{t('displaySettings.frenchTypographyHint')}</small>
        </span>
      </label>

      <button type="button" className="btn btn--ghost" onClick={settings.reset}>
        {t('displaySettings.reset')}
      </button>
    </div>
  )
}
