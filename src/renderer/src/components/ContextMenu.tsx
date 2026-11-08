import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import './overlays.css'

export interface MenuItem {
  id: string
  label: string
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
  /** Défini : l'élément est un choix exclusif (coché ou non). */
  checked?: boolean
  /** Pastille de couleur devant le libellé (statuts). */
  color?: string
  /** Trait de séparation avant cet élément. */
  separatorBefore?: boolean
}

interface Props {
  x: number
  y: number
  label: string
  /** Texte explicatif affiché en tête du menu (non interactif). */
  header?: string
  items: readonly MenuItem[]
  onClose: () => void
}

const EDGE = 8

/**
 * Menu contextuel : s'ouvre à un point de l'écran, se garde dans la fenêtre, se parcourt aux
 * flèches, se ferme avec Échap ou un clic à l'extérieur (le focus revient où il était).
 */
export function ContextMenu({ x, y, label, header, items, onClose }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })
  const previousFocus = useRef<Element | null>(document.activeElement)

  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const { width, height } = menu.getBoundingClientRect()
    setPosition({
      left: Math.max(EDGE, Math.min(x, window.innerWidth - width - EDGE)),
      top: Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE))
    })
  }, [x, y, items.length])

  // Le focus va au premier élément actif. Si le menu n'en a pas encore (suggestions en cours de
  // chargement), il prend le focus lui-même (Échap fonctionne) puis le donne au premier élément
  // actif dès qu'il apparaît.
  useEffect(() => {
    const menu = ref.current
    if (!menu) return
    const inside = menu.contains(document.activeElement) && document.activeElement !== menu
    if (inside) return
    const first = menu.querySelector<HTMLButtonElement>('button:not(:disabled)')
    if (first) first.focus()
    else menu.focus()
  }, [items])

  useEffect(() => {
    const outside = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const menu = ref.current
    document.addEventListener('mousedown', outside)
    window.addEventListener('blur', onClose)
    const restore = previousFocus.current
    return () => {
      document.removeEventListener('mousedown', outside)
      window.removeEventListener('blur', onClose)
      // Le focus revient où il était, SAUF si l'action choisie l'a donné ailleurs (renommer
      // ouvre un champ de saisie : lui reprendre le focus le refermerait aussitôt).
      const active = document.activeElement
      const focusMoved = active !== null && active !== document.body && !menu?.contains(active)
      if (!focusMoved && restore instanceof HTMLElement && document.contains(restore)) {
        restore.focus()
      }
    }
  }, [onClose])

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const buttons = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
    ]
    if (buttons.length === 0) return
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    let next = at
    if (e.key === 'ArrowDown') next = (at + 1) % buttons.length
    if (e.key === 'ArrowUp') next = (at - 1 + buttons.length) % buttons.length
    if (e.key === 'Home') next = 0
    if (e.key === 'End') next = buttons.length - 1
    buttons[next]?.focus()
  }

  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={position}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="context-menu"
    >
      {header && (
        <p className="context-menu__header" data-testid="context-menu-header">
          {header}
        </p>
      )}
      {items.map((item) => (
        <div key={item.id} role="none">
          {item.separatorBefore && <div className="context-menu__sep" role="separator" />}
          <button
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            className={`context-menu__item${item.danger ? ' context-menu__item--danger' : ''}`}
            disabled={item.disabled}
            data-testid={`menu-${item.id}`}
            onClick={() => {
              onClose()
              item.onSelect()
            }}
          >
            <span className="context-menu__mark" aria-hidden="true">
              {item.color ? (
                <span className="color-dot" style={{ background: item.color }} />
              ) : item.checked ? (
                <Check size={14} />
              ) : null}
            </span>
            <span className="context-menu__label">{item.label}</span>
            {item.color && item.checked && <Check size={14} aria-hidden="true" />}
          </button>
        </div>
      ))}
    </div>,
    document.body
  )
}
