/**
 * Focus des fenêtres modales (`aria-modal="true"`), pour toute l'application (phase 12c).
 *
 * - à l'ouverture, si rien n'a pris le focus dans la fenêtre, le premier contrôle le prend ;
 * - Tab et Maj+Tab bouclent dans la fenêtre au lieu de partir dans l'arrière-plan ;
 * - à la fermeture, le focus revient à l'élément qui l'avait avant l'ouverture.
 *
 * Un seul mécanisme observe le document : les fenêtres existantes et futures en profitent sans
 * code propre. Les panneaux non modaux (`aria-modal="false"`) ne sont pas concernés.
 */
const MODAL = '[aria-modal="true"]'
const FOCUSABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'

function isUsable(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') || el.closest('[hidden], [inert]')) return false
  const style = getComputedStyle(el)
  return style.display !== 'none' && style.visibility !== 'hidden'
}

export function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isUsable)
}

/** La fenêtre modale du dessus : la dernière dans l'ordre du document (les plus récentes sont ajoutées à la fin). */
function topModal(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(MODAL)
  return all.length > 0 ? (all[all.length - 1] ?? null) : null
}

export function installModalFocus(): () => void {
  const openers = new Map<HTMLElement, Element | null>()
  // Dernier élément ayant eu le focus hors d'une fenêtre modale : c'est lui qu'on rendra. On ne se
  // fie pas à `activeElement` à l'ouverture, car une fenêtre peut avoir pris le focus avant nous.
  let lastOutside: Element | null = document.activeElement
  // Dernier élément ayant eu le focus à l'intérieur de la fenêtre du dessus.
  let lastInside: Element | null = null
  const onFocusIn = (event: FocusEvent): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    const modal = topModal()
    if (!modal) {
      lastOutside = target
    } else if (modal.contains(target)) {
      lastInside = target
    } else if (!target.closest(MODAL)) {
      // Le focus a quitté la fenêtre sans que l'utilisateur l'ait voulu (ex. : l'éditeur, qui
      // reprend le focus en retard après un chargement) : sans cela, Échap et les flèches iraient
      // à l'arrière-plan. On le ramène dans la fenêtre.
      lastOutside = target
      const back = lastInside && modal.contains(lastInside) ? lastInside : focusableIn(modal)[0]
      ;(back instanceof HTMLElement ? back : modal).focus()
    }
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab' || event.defaultPrevented) return
    const modal = topModal()
    if (!modal) return
    const items = focusableIn(modal)
    if (items.length === 0) {
      event.preventDefault()
      modal.focus()
      return
    }
    const first = items[0]!
    const last = items[items.length - 1]!
    const active = document.activeElement
    if (!modal.contains(active)) {
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus()
    } else if (event.shiftKey && active === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const sync = (): void => {
    const present = new Set(document.querySelectorAll<HTMLElement>(MODAL))
    // Fenêtres ouvertes depuis la dernière observation.
    for (const modal of present) {
      if (openers.has(modal)) continue
      openers.set(modal, lastOutside)
      if (!modal.contains(document.activeElement)) {
        if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1')
        const target = focusableIn(modal)[0] ?? modal
        target.focus()
      }
    }
    // Fenêtres fermées : on rend le focus à l'ouvreur si personne d'autre ne l'a pris.
    for (const [modal, opener] of openers) {
      if (present.has(modal)) continue
      openers.delete(modal)
      const active = document.activeElement
      const lost = !active || active === document.body
      if (lost && opener instanceof HTMLElement && document.contains(opener)) opener.focus()
    }
  }

  const observer = new MutationObserver(sync)
  observer.observe(document.body, { childList: true, subtree: true })
  document.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('focusin', onFocusIn)
  sync()
  return () => {
    observer.disconnect()
    document.removeEventListener('keydown', onKeyDown, true)
    document.removeEventListener('focusin', onFocusIn)
    openers.clear()
  }
}
