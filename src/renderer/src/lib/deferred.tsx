import { lazy, Suspense } from 'react'
import type { ComponentType } from 'react'

/**
 * Chargement différé d'une partie de l'interface (phase 12c) : son code n'est lu qu'à la première
 * utilisation, ce qui garde le démarrage rapide. Pendant le chargement (quelques millisecondes,
 * le code est local) rien n'est affiché : un indicateur ferait clignoter l'écran.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function deferred<C extends ComponentType<any>>(
  load: () => Promise<{ default: C }>
): ComponentType<React.ComponentProps<C>> {
  const Lazy = lazy(load)
  function Deferred(props: React.ComponentProps<C>): React.JSX.Element {
    return (
      <Suspense fallback={null}>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <Lazy {...(props as any)} />
      </Suspense>
    )
  }
  return Deferred
}
