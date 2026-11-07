import { useTranslation } from 'react-i18next'
import { formatNumber } from '@renderer/lib/format'
import { useEditorStore } from '@renderer/store/editor-store'

/** Compteurs en direct sous le texte : mots, caractères (avec/sans espaces), temps de lecture. */
export function SceneStats(): React.JSX.Element {
  const { t } = useTranslation()
  const stats = useEditorStore((s) => s.stats)
  const words = stats?.words ?? 0
  return (
    <div className="scene-stats" role="status" data-testid="scene-stats" aria-live="off">
      <span data-testid="stat-words">
        {t('editor.stats.words', { count: words, formatted: formatNumber(words) })}
      </span>
      <span data-testid="stat-chars">
        {t('editor.stats.chars', { formatted: formatNumber(stats?.chars ?? 0) })}
      </span>
      <span data-testid="stat-chars-no-spaces">
        {t('editor.stats.charsNoSpaces', { formatted: formatNumber(stats?.charsNoSpaces ?? 0) })}
      </span>
      <span data-testid="stat-reading">
        {t('editor.stats.reading', { count: stats?.readingMinutes ?? 0 })}
      </span>
    </div>
  )
}
