import { useEffect, useRef, useState } from 'react'

/** Largeur (px) d'un conteneur, suivie à chaque redimensionnement ; `fallback` hors navigateur (tests). */
export function useWidth<T extends HTMLElement>(
  fallback = 640
): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0]?.contentRect.width ?? 0)
      if (next > 0) setWidth(next)
    })
    observer.observe(el)
    const initial = Math.floor(el.getBoundingClientRect().width)
    if (initial > 0) setWidth(initial)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}
