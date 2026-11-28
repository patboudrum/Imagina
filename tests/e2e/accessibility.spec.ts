/// <reference lib="dom" />
import { readFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, stubFolderDialog, write } from './helpers'

// Audit automatique d'accessibilité (axe-core, règles WCAG A / AA) de chaque écran, en clair et en
// sombre, puis contrôles au clavier : lien d'évitement, focus au changement de section, piège de
// focus dans une fenêtre modale. Un audit automatique ne remplace pas un essai avec un lecteur
// d'écran (voir PROGRESS) : il attrape les erreurs de structure, de nom accessible et de contraste.

const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')

interface Violation {
  id: string
  impact: string | null
  help: string
  nodes: { target: unknown[]; html: string }[]
}

async function audit(page: Page, label: string): Promise<string[]> {
  // Les fondus d'entrée fausseraient le calcul des contrastes (couleurs mi-transparentes).
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined))
    )
  )
  // `evaluate` n'est pas soumis à la politique de sécurité de la page (script-src 'self').
  await page.evaluate(AXE)
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<unknown> } }
    ).axe
    const result = (await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    })) as { violations: unknown[] }
    return result.violations
  })
  return (violations as Violation[]).map(
    (v) =>
      `[${label}] ${v.id} (${v.impact}) : ${v.help}\n` +
      v.nodes
        .slice(0, 3)
        .map((n) => `    ${JSON.stringify(n.target)} ${n.html.slice(0, 120)}`)
        .join('\n')
  )
}

test('accessibilité : audit axe de chaque section, en clair et en sombre', async () => {
  test.setTimeout(180_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  const problems: string[] = []
  try {
    problems.push(...(await audit(page, 'accueil')))
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    problems.push(...(await audit(page, 'nouveau projet')))
    await page.getByTestId('field-title').fill('Audit')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Elle poussa la porte sans bruit.')

    for (const theme of ['light', 'dark'] as const) {
      await page.getByTestId('nav-parametres').click()
      await page.getByTestId(`settings-theme-${theme}`).click()
      await page.getByTestId('nav-cartable').click()
      for (const view of ['write', 'cards', 'outline', 'manuscript'] as const) {
        await page.getByTestId(`view-${view}`).click()
        problems.push(...(await audit(page, `cartable/${view}/${theme}`)))
      }
      await page.getByTestId('view-write').click()
      for (const section of ['monde', 'recherche', 'statistiques', 'export'] as const) {
        await page.getByTestId(`nav-${section}`).click()
        problems.push(...(await audit(page, `${section}/${theme}`)))
      }
      await page.getByTestId('nav-parametres').click()
      problems.push(...(await audit(page, `parametres/${theme}`)))
    }
    expect(problems, problems.join('\n')).toEqual([])
  } finally {
    await app.close()
  }
})

test('accessibilité : clavier, focus, réglages d’apparence et pages Paramètres', async () => {
  test.setTimeout(180_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  const problems: string[] = []
  const activeId = (): Promise<string> =>
    page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '')
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Clavier')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Elle poussa la porte sans bruit.')

    // ── Lien d'évitement : hors écran, puis visible quand il a le focus ──
    const skip = page.getByTestId('skip-to-content')
    const hidden = await skip.boundingBox()
    expect(hidden && hidden.y + hidden.height <= 0).toBe(true)
    // Il est le premier arrêt de tabulation de l'espace de travail.
    expect(
      await page.evaluate(
        () =>
          document
            .querySelector<HTMLElement>('[data-testid="workspace"]')!
            .querySelector<HTMLElement>('a[href], button, input, select, textarea')?.dataset[
            'testid'
          ]
      )
    ).toBe('skip-to-content')
    await skip.focus()
    await expect(skip).toBeFocused()
    const box = await skip.boundingBox()
    expect(box && box.y >= 0).toBe(true)
    await page.keyboard.press('Enter')
    expect(await activeId()).toBe('stage')

    // ── Changement de section : le focus va au titre de la zone ──
    await page.getByTestId('nav-monde').click()
    expect(await activeId()).toBe('section-title')
    await expect(page.getByTestId('section-title')).toHaveText('Monde')

    // ── Fenêtre modale (palette) : le focus y entre, y reste, puis revient à l'ouvreur ──
    await page.getByTestId('section-title').focus()
    await page.keyboard.press('Control+k')
    const palette = page.getByRole('dialog')
    await expect(palette).toBeVisible()
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab')
      expect(
        await page.evaluate(() => !!document.activeElement?.closest('[aria-modal="true"]'))
      ).toBe(true)
    }
    await page.keyboard.press('Shift+Tab')
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('[aria-modal="true"]'))
    ).toBe(true)
    await page.keyboard.press('Escape')
    await expect(palette).toHaveCount(0)
    expect(await activeId()).toBe('section-title')

    // ── Réglages d'apparence : taille, contraste renforcé, page sépia, mouvement réduit ──
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-contrast').check()
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
    await page.getByTestId('settings-motion').check()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
    await page.locator('#set-ui-scale').fill('150')
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize))
      .toBe('24px')
    for (const category of [
      'appearance',
      'editor',
      'focus',
      'correction',
      'ai',
      'backups',
      'shortcuts',
      'about'
    ]) {
      await page.getByTestId(`settings-cat-${category}`).click()
      problems.push(...(await audit(page, `parametres/${category}/contraste`)))
    }
    // Assistant IA : page développée (Ollama, puis OpenRouter avec consentement et clé), et fenêtre
    // de conversation (aucune connexion n'est établie tant qu'aucun message n'est envoyé).
    await page.getByTestId('settings-cat-ai').click()
    await page.getByTestId('settings-ai-enabled').check()
    await page.getByTestId('settings-ai-model').fill('llama3')
    await page.getByTestId('settings-ai-model').blur()
    problems.push(...(await audit(page, 'parametres/ai/ollama')))
    await page.getByTestId('settings-ai-provider').selectOption('openrouter')
    await expect(page.getByTestId('settings-ai-consent')).toBeVisible()
    problems.push(...(await audit(page, 'parametres/ai/openrouter')))
    await page.getByTestId('settings-ai-provider').selectOption('ollama')
    await page.getByTestId('settings-ai-model').fill('llama3')
    await page.getByTestId('settings-ai-model').blur()
    await page.getByTestId('nav-cartable').click()
    await page.getByTestId('open-ai').click()
    await expect(page.getByTestId('ai-dialog')).toBeVisible()
    problems.push(...(await audit(page, 'assistant IA/fenêtre')))
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('ai-dialog')).toHaveCount(0)
    // Aide à l'écriture (phase 13b) : « reformuler » avec une sélection, puis « décrire » ; aucune
    // connexion n'est établie tant que « Proposer » n'est pas pressé.
    await page.getByTestId('editor-content').click()
    await page.keyboard.press('Control+A')
    await page.getByTestId('tb-ai-rephrase').click()
    await expect(page.getByTestId('ai-assist')).toBeVisible()
    problems.push(...(await audit(page, 'assistant IA/reformuler')))
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('ai-assist')).toHaveCount(0)
    await page.getByTestId('tb-ai-describe').click()
    await expect(page.getByTestId('ai-assist')).toBeVisible()
    problems.push(...(await audit(page, 'assistant IA/décrire')))
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('ai-assist')).toHaveCount(0)
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-ai').click()
    await page.getByTestId('settings-ai-enabled').uncheck()
    await page.getByTestId('settings-cat-editor').click()
    await page.getByTestId('settings-page-sepia').click()
    await expect(page.getByTestId('settings-preview')).toHaveAttribute('data-editor-theme', 'sepia')
    problems.push(...(await audit(page, 'parametres/page sépia')))

    // La page sépia s'applique à l'éditeur ; l'application garde son thème (sombre ici).
    await page.getByTestId('settings-cat-appearance').click()
    await page.getByTestId('settings-theme-dark').click()
    await page.getByTestId('nav-cartable').click()
    await expect(page.locator('.scene-editor__scroll')).toHaveAttribute(
      'data-editor-theme',
      'sepia'
    )
    const colors = await page.evaluate(() => ({
      page: getComputedStyle(document.querySelector('.scene-editor__scroll')!).backgroundColor,
      app: getComputedStyle(document.body).backgroundColor
    }))
    expect(colors.page).not.toBe(colors.app)
    problems.push(...(await audit(page, 'cartable/page sépia + sombre + contraste')))
    expect(problems, problems.join('\n')).toEqual([])
  } finally {
    await app.close()
  }
})
