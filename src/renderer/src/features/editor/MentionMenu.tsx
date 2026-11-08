import { useTranslation } from 'react-i18next'
import { useWorldStore } from '@renderer/store/world-store'
import type { MentionSuggestion } from './mention-extension'

/** Menu de choix d'une fiche pendant la saisie `@…` (le focus reste dans l'éditeur). */
export function MentionMenu({ suggestion }: { suggestion: MentionSuggestion }): React.JSX.Element {
  const { t } = useTranslation()
  const categories = useWorldStore((s) => s.categories)
  const flipUp = suggestion.bottom > window.innerHeight - 260
  const style: React.CSSProperties = {
    left: Math.max(8, Math.min(suggestion.left, window.innerWidth - 300)),
    ...(flipUp
      ? { bottom: window.innerHeight - suggestion.top + 4 }
      : { top: suggestion.bottom + 4 })
  }
  const active = suggestion.items[suggestion.index]

  return (
    <div className="mention-menu" style={style} data-testid="mention-menu">
      <ul role="listbox" aria-label={t('world.mention.menuLabel')} className="mention-menu__list">
        {suggestion.items.map((item, i) => {
          const category = categories.find((c) => c.id === item.categoryId)
          return (
            <li
              key={`${item.entityId}-${item.text}`}
              role="option"
              aria-selected={i === suggestion.index}
              className={`mention-menu__item${i === suggestion.index ? ' mention-menu__item--active' : ''}`}
              data-testid="mention-option"
              // mousedown (et non click) : le focus ne doit pas quitter l'éditeur.
              onMouseDown={(e) => {
                e.preventDefault()
                suggestion.select(item)
              }}
            >
              <span
                className="color-dot"
                style={{ background: category?.color ?? 'var(--color-border)' }}
                aria-hidden="true"
              />
              <span className="mention-menu__text">{item.text}</span>
              {item.text !== item.name && (
                <span className="mention-menu__hint">
                  {t('world.mention.alias', { name: item.name })}
                </span>
              )}
              {category && <span className="mention-menu__kind">{category.singular}</span>}
            </li>
          )
        })}
      </ul>
      <p className="mention-menu__help">{t('world.mention.help')}</p>
      <span className="sr-only" role="status" aria-live="polite">
        {active
          ? t('world.mention.announce', { name: active.text, count: suggestion.items.length })
          : ''}
      </span>
    </div>
  )
}
