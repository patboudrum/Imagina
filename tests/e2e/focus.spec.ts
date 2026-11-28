import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, stubFolderDialog, write } from './helpers'

// Mode sans distraction (phase 9) : plein écran épuré, réapparition de la barre, machine à écrire,
// focus sur le paragraphe / la phrase, sortie sans perte de texte.

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

/**
 * Position verticale du curseur dans la zone d'écriture (0 = haut, 1 = bas). Le script est une
 * chaîne : ces tests n'ont pas les types du DOM.
 */
async function caretRatio(page: Page): Promise<number> {
  return page.evaluate<number>(`(() => {
    const range = window.getSelection()?.getRangeAt(0)
    const scroller = document.querySelector('.scene-editor__scroll')
    if (!range || !scroller) return -1
    let rect = range.getBoundingClientRect()
    // Un curseur dans un paragraphe vide n'a pas de géométrie propre : on prend celle du nœud.
    if (rect.height === 0) {
      const node = range.startContainer
      const el = node instanceof Element ? node : node.parentElement
      rect = el.getBoundingClientRect()
    }
    const box = scroller.getBoundingClientRect()
    return ((rect.top + rect.bottom) / 2 - box.top) / box.height
  })()`)
}

test('mode sans distraction : interface masquée, machine à écrire, focus, sortie sans perte', async () => {
  test.setTimeout(150_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Phare')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    // ── Sans scène : le mode refuse et explique ──
    await page.keyboard.press('F11')
    await expect(page.getByTestId('workspace')).toHaveAttribute('data-focus', 'false')
    await expect(page.locator('.statusbar')).toContainText('Choisissez une scène')

    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Premier paragraphe.')
    await saved(page)

    // ── Entrée : bouton de l'en-tête ; tout est masqué sauf le texte ──
    await page.getByTestId('enter-focus').click()
    const workspace = page.getByTestId('workspace')
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    for (const hidden of ['.sidebar', '.nav-panel', '.statusbar', '.stage__header']) {
      await expect(page.locator(hidden)).toBeHidden()
    }
    await expect(page.getByTestId('inspector')).toBeHidden()
    await expect(page.getByRole('toolbar', { name: "Barre d'outils de l'éditeur" })).toHaveCount(0)
    await expect(page.getByTestId('scene-stats')).toHaveCount(0)
    await expect(page.getByTestId('editor-content')).toBeVisible()
    // La fenêtre est en plein écran, et l'éditeur a gardé le curseur.
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen())
      )
      .toBe(true)
    await expect(page.getByTestId('editor-content')).toBeFocused()
    await expect(page.getByTestId('focus-words')).toHaveText('2 mots')

    // ── La barre est visible à l'entrée, puis se masque ; elle réapparaît à la souris ──
    const bar = page.getByTestId('focus-bar')
    await expect(bar).toHaveAttribute('data-visible', 'true')
    // Souris écartée de la barre (survolée, elle resterait visible), puis immobile.
    await page.mouse.move(10, 500)
    await expect(bar).toHaveAttribute('data-visible', 'false', { timeout: 6000 })
    await page.mouse.move(300, 300)
    await page.mouse.move(340, 320)
    await expect(bar).toHaveAttribute('data-visible', 'true')
    // Écrire la masque aussitôt.
    await page.getByTestId('editor-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' Suite.')
    await expect(bar).toHaveAttribute('data-visible', 'false')
    await expect(page.getByTestId('focus-words')).toHaveText('3 mots')

    // ── Focus « paragraphe » : un seul bloc net, les autres estompés ──
    await page.keyboard.press('Enter')
    await page.keyboard.type('Deuxième paragraphe.')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Troisième paragraphe.')
    await page.mouse.move(200, 100)
    await page.mouse.move(240, 120)
    await page.getByTestId('focus-bar-settings').click()
    await page.getByTestId('focus-level').selectOption('paragraph')
    await page.keyboard.press('Escape') // ferme les réglages sans quitter le mode
    await expect(page.getByTestId('focus-settings')).toHaveCount(0)
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    const blocks = page.locator('[data-testid="editor-content"] > p')
    await expect(page.locator('.focus-active')).toHaveCount(1)
    await expect(page.locator('.focus-active')).toHaveText('Troisième paragraphe.')
    await expect(blocks.first()).toHaveCSS('opacity', '0.32')
    await expect(page.locator('.focus-active')).toHaveCSS('opacity', '1')
    // Le focus suit le curseur.
    await page.keyboard.press('ArrowUp')
    await expect(page.locator('.focus-active')).toHaveText('Deuxième paragraphe.')

    // ── Focus « phrase » ──
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' Elle sort. Il pleut.')
    await page.mouse.move(210, 110)
    await page.mouse.move(250, 130)
    await page.getByTestId('focus-bar-settings').click()
    await page.getByTestId('focus-level').selectOption('sentence')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('focus-settings')).toHaveCount(0)
    await page.getByTestId('editor-content').click()
    await page.keyboard.press('Control+End')
    const dimmed = page.locator('.focus-dim')
    await expect(dimmed).toHaveText('Troisième paragraphe. Elle sort. ')
    await expect(dimmed.first()).toHaveCSS('opacity', '0.38')

    // ── Machine à écrire : la ligne courante reste vers 45 % de la hauteur ──
    await page.mouse.move(220, 120)
    await page.mouse.move(260, 140)
    await page.getByTestId('focus-bar-typewriter').click()
    await page.getByTestId('editor-content').click()
    await page.keyboard.press('Control+End')
    for (let i = 1; i <= 25; i += 1) {
      await page.keyboard.press('Enter')
      await page.keyboard.type(`Ligne ${i} de la page qui défile.`)
    }
    await expect.poll(async () => Math.abs((await caretRatio(page)) - 0.45)).toBeLessThan(0.05)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Encore une ligne.')
    await expect.poll(async () => Math.abs((await caretRatio(page)) - 0.45)).toBeLessThan(0.05)

    // ── Sortie par Échap : interface rétablie, plein écran quitté, texte intact et enregistré ──
    await page.keyboard.press('Escape')
    await expect(workspace).toHaveAttribute('data-focus', 'false')
    await expect(page.locator('.sidebar')).toBeVisible()
    await expect(page.locator('.focus-active')).toHaveCount(0)
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen())
      )
      .toBe(false)
    await saved(page)
    await expect(page.getByTestId('editor-content')).toContainText('Encore une ligne.')
    await expect(page.getByTestId('editor-content')).toContainText('Premier paragraphe. Suite.')

    // ── F11 entre et sort ; sortir du plein écran par le système quitte le mode ──
    await page.keyboard.press('F11')
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setFullScreen(false)
    )
    await expect(workspace).toHaveAttribute('data-focus', 'false')
    await page.keyboard.press('F11')
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    await page.keyboard.press('F11')
    await expect(workspace).toHaveAttribute('data-focus', 'false')

    // ── Rentrer à nouveau dans le mode retrouve le texte ──
    await page.getByTestId('enter-focus').click()
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    await expect(page.getByTestId('editor-content')).toContainText('Encore une ligne.')
  } finally {
    await app.close()
  }
})

// Régression (CI Windows) : le système annonce la sortie du plein écran de façon asynchrone. Un
// évènement « sortie » arrivé alors que la fenêtre est de nouveau en plein écran (F11 pressé
// juste après une sortie) ne doit pas faire quitter le mode : l'interface suit l'état réel de la
// fenêtre, pas la valeur portée par l'évènement.
test('un évènement « sortie du plein écran » périmé ne fait pas quitter le mode', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Phare')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Premier paragraphe.')
    await saved(page)

    await page.getByTestId('enter-focus').click()
    const workspace = page.getByTestId('workspace')
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    // La fenêtre est réellement en plein écran avant de simuler l'évènement tardif.
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen())
      )
      .toBe(true)

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.emit('leave-full-screen')
    })
    // On laisse à l'évènement le temps d'atteindre l'interface avant de conclure qu'il est ignoré.
    await page.waitForTimeout(600)
    await expect(workspace).toHaveAttribute('data-focus', 'true')
    await expect(page.getByTestId('editor-content')).toContainText('Premier paragraphe.')
  } finally {
    await app.close()
  }
})
