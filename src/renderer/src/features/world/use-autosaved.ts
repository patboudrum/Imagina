import { useEffect, useRef } from 'react'
import { Autosaver } from '@renderer/lib/autosave'
import { registerFlush } from '@renderer/lib/flush-registry'

/**
 * Enregistrement automatique d'une valeur (texte, liste…) d'une fiche : même mécanique que le
 * texte des scènes (délai, réessai, enregistrement forcé au changement de fiche, à la
 * fermeture du projet et de la fenêtre). `save` doit rejeter en cas d'échec.
 * `scope` change quand on passe à une autre fiche : ce qui est en attente est alors écrit.
 */
export function useAutosaved<T>(
  scope: string,
  save: (value: T) => Promise<void>
): { schedule: (value: T) => void; flush: () => Promise<void> } {
  const saveRef = useRef(save)
  useEffect(() => {
    saveRef.current = save
  })
  const saver = useRef<Autosaver | null>(null)

  /**
   * L'enregistreur est créé à la première utilisation, pas seulement dans l'effet : une saisie
   * reçue avant l'exécution des effets du composant (évènement juste après l'affichage) serait
   * sinon ignorée sans aucune trace. Le constructeur ne démarre aucune minuterie.
   */
  const current = (): Autosaver =>
    (saver.current ??= new Autosaver({
      delayMs: 700,
      maxWaitMs: 4000,
      save: (serialized) => saveRef.current(JSON.parse(serialized) as T)
    }))

  useEffect(() => {
    const autosaver = current()
    const unregister = registerFlush(() => autosaver.flush())
    return () => {
      unregister()
      void autosaver.flush().finally(() => autosaver.dispose())
      saver.current = null
    }
    // `current` ne dépend que de références stables : seule la fiche (scope) relance l'effet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope])

  return {
    schedule: (value) => current().schedule(JSON.stringify(value)),
    flush: async () => {
      await saver.current?.flush()
    }
  }
}
