import { useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { useUiStore } from '@renderer/store/ui-store'
import { buildCommands, filterCommands } from './commands'
import { useCommandShortcut } from './use-shortcut-label'
import './command-palette.css'

/** Monte la boîte de dialogue uniquement à l'ouverture : l'état est ainsi réinitialisé. */
export function CommandPalette(): React.JSX.Element | null {
  const open = useUiStore((s) => s.paletteOpen)
  return open ? <PaletteDialog /> : null
}

/** Raccourci actuel de la commande, s'il y en a un. */
function PaletteShortcut({ id }: { id: string }): React.JSX.Element | null {
  const shortcut = useCommandShortcut(id)
  return shortcut ? <kbd className="palette__kbd">{shortcut}</kbd> : null
}

function PaletteDialog(): React.JSX.Element {
  const { t } = useTranslation()
  const close = useUiStore((s) => s.closePalette)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const commands = useMemo(() => buildCommands(t), [t])
  const results = useMemo(() => filterCommands(commands, query), [commands, query])

  const runAt = (i: number): void => {
    const command = results[i]
    if (!command) return
    close()
    command.run()
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      runAt(index)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  return (
    <div className="palette__overlay" onMouseDown={close}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.title')}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="palette__field">
          <Search size={18} aria-hidden="true" />
          <input
            autoFocus
            className="palette__input"
            value={query}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.placeholder')}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[index] ? `palette-${results[index].id}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
          />
        </div>
        <ul className="palette__list" id="palette-list" role="listbox">
          {results.map((c, i) => (
            <li
              key={c.id}
              id={`palette-${c.id}`}
              role="option"
              aria-selected={i === index}
              className={`palette__item${i === index ? ' palette__item--active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => runAt(i)}
            >
              <span className="palette__label">{c.label}</span>
              <PaletteShortcut id={c.id} />
            </li>
          ))}
          {results.length === 0 && <li className="palette__empty">{t('palette.empty')}</li>}
        </ul>
      </div>
    </div>
  )
}
