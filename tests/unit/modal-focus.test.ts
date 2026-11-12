import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installModalFocus } from '@renderer/lib/modal-focus'

function tab(shift = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey: shift,
    bubbles: true,
    cancelable: true
  })
  document.activeElement?.dispatchEvent(event)
  return event
}

// Laisse l'observateur de mutations s'exécuter.
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('focus des fenêtres modales', () => {
  let stop: () => void
  let opener: HTMLButtonElement

  beforeEach(() => {
    document.body.innerHTML = '<button id="before">avant</button><button id="after">après</button>'
    opener = document.getElementById('before') as HTMLButtonElement
    opener.focus()
    stop = installModalFocus()
  })

  afterEach(() => {
    stop()
    document.body.innerHTML = ''
  })

  function openModal(modal = 'true'): HTMLElement {
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', modal)
    dialog.innerHTML =
      '<button id="a">A</button><input id="b" /><button id="c" disabled>C</button><button id="d">D</button>'
    document.body.append(dialog)
    return dialog
  }

  it('donne le focus au premier contrôle à l’ouverture', async () => {
    openModal()
    await settle()
    expect(document.activeElement?.id).toBe('a')
  })

  it('ne touche pas au focus d’une fenêtre non modale', async () => {
    openModal('false')
    await settle()
    expect(document.activeElement).toBe(opener)
  })

  it('boucle : Tab sur le dernier contrôle revient au premier, Maj+Tab sur le premier va au dernier', async () => {
    openModal()
    await settle()
    document.getElementById('d')?.focus()
    expect(tab().defaultPrevented).toBe(true)
    expect(document.activeElement?.id).toBe('a')
    expect(tab(true).defaultPrevented).toBe(true)
    expect(document.activeElement?.id).toBe('d')
  })

  it('laisse Tab suivre son cours à l’intérieur (le contrôle désactivé est ignoré)', async () => {
    openModal()
    await settle()
    document.getElementById('a')?.focus()
    expect(tab().defaultPrevented).toBe(false)
  })

  it('ramène dans la fenêtre un focus pris en retard par l’arrière-plan (ex. : l’éditeur)', async () => {
    openModal()
    await settle()
    document.getElementById('b')?.focus()
    document.getElementById('after')?.focus()
    // Revient là où il était dans la fenêtre, pas à un endroit arbitraire.
    expect(document.activeElement?.id).toBe('b')
  })

  it('ne ramène rien quand aucune fenêtre modale n’est ouverte', () => {
    document.getElementById('after')?.focus()
    expect(document.activeElement?.id).toBe('after')
  })

  it('rend le focus à l’élément d’origine à la fermeture', async () => {
    const dialog = openModal()
    await settle()
    dialog.remove()
    await settle()
    expect(document.activeElement).toBe(opener)
  })

  it('ne reprend pas le focus si l’utilisateur l’a déjà donné ailleurs', async () => {
    const dialog = openModal()
    await settle()
    const other = document.getElementById('after') as HTMLButtonElement
    dialog.remove()
    other.focus()
    await settle()
    expect(document.activeElement).toBe(other)
  })

  it('avec deux fenêtres empilées, la dernière piège le focus', async () => {
    openModal()
    await settle()
    const top = document.createElement('div')
    top.setAttribute('aria-modal', 'true')
    top.innerHTML = '<button id="x">X</button><button id="y">Y</button>'
    document.body.append(top)
    await settle()
    expect(document.activeElement?.id).toBe('x')
    document.getElementById('y')?.focus()
    tab()
    expect(document.activeElement?.id).toBe('x')
  })
})
