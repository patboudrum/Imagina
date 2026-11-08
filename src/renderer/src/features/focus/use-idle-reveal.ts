import { useEffect, useState } from 'react'
import { isInEditorText } from './dom'

/** Délai sans mouvement de la souris avant de masquer à nouveau l'interface. */
export const IDLE_HIDE_MS = 2500

/**
 * Interface « qui se réveille » : visible un instant à l'entrée du mode, puis à chaque mouvement
 * de la souris, et masquée après un court moment d'inactivité ou dès qu'on tape dans le texte.
 * `pinned` la garde visible (souris dessus, réglages ouverts, focus clavier dedans).
 */
export function useIdleReveal(active: boolean, pinned: boolean): boolean {
  const [awake, setAwake] = useState(false)

  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const wake = (): void => {
      setAwake(true)
      clearTimeout(timer)
      timer = setTimeout(() => setAwake(false), IDLE_HIDE_MS)
    }
    const onMove = (e: MouseEvent): void => {
      // Un défilement (machine à écrire) ou un changement de mise en page déplace le contenu sous
      // une souris immobile : le navigateur émet alors un mouvement nul, à ignorer.
      if (e.movementX === 0 && e.movementY === 0) return
      wake()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (!isInEditorText(e.target)) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1) return
      clearTimeout(timer)
      setAwake(false)
    }
    wake()
    window.addEventListener('mousemove', onMove)
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('keydown', onKey, true)
      setAwake(false)
    }
  }, [active])

  return awake || (active && pinned)
}
