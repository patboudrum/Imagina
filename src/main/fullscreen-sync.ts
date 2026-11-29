/** Ce dont on a besoin d'une fenêtre : l'état et ses deux évènements (`BrowserWindow` convient). */
export interface FullScreenWindow {
  isFullScreen: () => boolean
  // Deux signatures, comme `BrowserWindow.on` (une union d'évènements n'est pas acceptée par ses surcharges).
  on(event: 'enter-full-screen', listener: () => void): unknown
  on(event: 'leave-full-screen', listener: () => void): unknown
}

/**
 * Annonce à l'interface les VRAIS changements d'état du plein écran.
 *
 * Quitter le mode sans distraction rappelle `setFullScreen(false)`, et sous Windows cela émet un
 * second évènement `leave-full-screen` alors que la fenêtre n'est déjà plus en plein écran.
 * Ce doublon peut arriver à l'interface après un nouveau F11 et lui faire quitter un mode que
 * l'on vient de relancer. Une « sortie » n'est donc annoncée que si la fenêtre était en plein
 * écran et ne l'est plus.
 */
export function watchFullScreen(
  win: FullScreenWindow,
  notify: (fullScreen: boolean) => void
): void {
  let inFullScreen = win.isFullScreen()
  win.on('enter-full-screen', () => {
    inFullScreen = true
    notify(true)
  })
  win.on('leave-full-screen', () => {
    // Doublon (déjà sorti) ou évènement périmé (la fenêtre est de nouveau en plein écran) : rien.
    if (!inFullScreen || win.isFullScreen()) return
    inFullScreen = false
    notify(false)
  })
}
