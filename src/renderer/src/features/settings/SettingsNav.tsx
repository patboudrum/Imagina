import { useTranslation } from 'react-i18next'
import {
  Archive,
  Keyboard,
  Info,
  Palette,
  PenLine,
  Sparkles,
  SpellCheck,
  Maximize2
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  SETTINGS_CATEGORIES,
  useSettingsStore,
  type SettingsCategory
} from '@renderer/store/settings-store'

const ICONS: Record<SettingsCategory, LucideIcon> = {
  appearance: Palette,
  editor: PenLine,
  focus: Maximize2,
  correction: SpellCheck,
  ai: Sparkles,
  backups: Archive,
  shortcuts: Keyboard,
  about: Info
}

/** Panneau de gauche des Paramètres : les catégories. */
export function SettingsNav(): React.JSX.Element {
  const { t } = useTranslation()
  const category = useSettingsStore((s) => s.category)
  const setCategory = useSettingsStore((s) => s.setCategory)
  return (
    <nav
      className="stats-nav"
      aria-label={t('sections.parametres.navTitle')}
      data-testid="settings-nav"
    >
      {SETTINGS_CATEGORIES.map((c) => {
        const Icon = ICONS[c]
        return (
          <button
            key={c}
            type="button"
            className={`stats-nav__item${category === c ? ' stats-nav__item--on' : ''}`}
            aria-current={category === c ? 'page' : undefined}
            onClick={() => setCategory(c)}
            data-testid={`settings-cat-${c}`}
          >
            <Icon size={18} aria-hidden="true" />
            <span>
              <strong>{t(`settings.categories.${c}`)}</strong>
              <small>{t(`settings.categories.${c}Hint`)}</small>
            </span>
          </button>
        )
      })}
    </nav>
  )
}
