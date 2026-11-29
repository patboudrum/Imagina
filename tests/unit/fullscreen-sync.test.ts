// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { watchFullScreen, type FullScreenWindow } from '../../src/main/fullscreen-sync'

/** Fenêtre factice : l'état est piloté à la main, les évènements sont émis explicitement. */
function fakeWindow(initial = false) {
  let fullScreen = initial
  const listeners = { enter: [] as (() => void)[], leave: [] as (() => void)[] }
  const win: FullScreenWindow = {
    isFullScreen: () => fullScreen,
    on: (event: string, listener: () => void) => {
      ;(event === 'enter-full-screen' ? listeners.enter : listeners.leave).push(listener)
    }
  }
  return {
    win,
    /** Le système met la fenêtre en plein écran, puis l'annonce. */
    enter() {
      fullScreen = true
      listeners.enter.forEach((l) => l())
    },
    /** Le système sort du plein écran, puis l'annonce. */
    leave() {
      fullScreen = false
      listeners.leave.forEach((l) => l())
    },
    /** Évènement de sortie sans changement d'état (doublon ou évènement périmé). */
    emitLeaveOnly() {
      listeners.leave.forEach((l) => l())
    },
    setState(value: boolean) {
      fullScreen = value
    }
  }
}

function watch(initial = false) {
  const w = fakeWindow(initial)
  const received: boolean[] = []
  watchFullScreen(w.win, (value) => received.push(value))
  return { ...w, received }
}

describe('watchFullScreen', () => {
  it('annonce l’entrée puis la sortie réelles', () => {
    const w = watch()
    w.enter()
    w.leave()
    expect(w.received).toEqual([true, false])
  })

  // Régression : sous Windows, quitter le mode émet un second « leave-full-screen » alors que la
  // fenêtre n'est plus en plein écran ; arrivé après un nouveau F11, il faisait quitter le mode.
  it('ignore le doublon d’une sortie déjà annoncée', () => {
    const w = watch()
    w.enter()
    w.leave()
    w.emitLeaveOnly()
    w.emitLeaveOnly()
    expect(w.received).toEqual([true, false])
  })

  it('le doublon ne gêne pas un nouveau cycle entrée / sortie', () => {
    const w = watch()
    w.enter()
    w.leave()
    w.emitLeaveOnly()
    w.enter()
    w.leave()
    expect(w.received).toEqual([true, false, true, false])
  })

  it('ignore une sortie périmée quand la fenêtre est de nouveau en plein écran', () => {
    const w = watch()
    w.enter()
    w.emitLeaveOnly() // l'état est toujours « plein écran »
    expect(w.received).toEqual([true])
  })

  it('une sortie qui n’a jamais été précédée d’une entrée n’est pas annoncée', () => {
    const w = watch()
    w.emitLeaveOnly()
    expect(w.received).toEqual([])
  })

  it('une fenêtre déjà en plein écran à l’ouverture annonce sa sortie', () => {
    const w = watch(true)
    w.leave()
    expect(w.received).toEqual([false])
  })
})
