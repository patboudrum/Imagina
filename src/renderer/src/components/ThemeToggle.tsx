import { useTranslation } from 'react-i18next'
import { Monitor, Moon, Sun } from 'lucide-react'
import type { ThemeSource } from '@shared/ipc'
import { useUiStore } from '@renderer/store/ui-store'

const ICONS = { light: Sun, dark: Moon, system: Monitor } as const satisfies Record<
  ThemeSource,
  unknown
>

/** Bouton qui fait défiler : clair → sombre → système. */
export function ThemeToggle({ className }: { className?: string }): React.JSX.Element {
  const { t } = useTranslation()
  const themeSource = useUiStore((s) => s.themeSource)
  const cycleTheme = useUiStore((s) => s.cycleTheme)
  const Icon = ICONS[themeSource]
  const label = t('theme.switchTo', { current: t(`theme.${themeSource}`) })

  return (
    <button
      type="button"
      className={className ?? 'btn btn--ghost'}
      onClick={cycleTheme}
      aria-label={label}
      title={label}
      data-testid="theme-toggle"
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  )
}
