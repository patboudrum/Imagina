import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { ProjectSession } from '../../src/main/data/project-session'
import { launch } from './helpers'

// Gros roman (≈ 300 000 mots, 600 scènes) : chaque vue du Cartable s'affiche dans un délai raisonnable
// et l'éditeur reste réactif (phase 12c). Les budgets sont larges : ils attrapent une régression
// grossière (rendu de tout le plan à chaque frappe, vue qui gèle), pas une variation de quelques ms.

const WORDS = ['la', 'forêt', 'brume', 'chevalier', 'épée', 'rivière', 'nuit', 'silence', 'Aldéran']

function paragraph(i: number): Record<string, unknown> {
  const text = Array.from({ length: 100 }, (_, k) => WORDS[(i + k) % WORDS.length]).join(' ')
  return { type: 'paragraph', content: [{ type: 'text', text: `${text}.` }] }
}

test('gros roman : plan, vues, éditeur restent fluides', async () => {
  test.setTimeout(240_000)
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))

  const session = ProjectSession.create(projectsDir, {
    title: 'Fresque',
    author: 'A. Auteur',
    genre: '',
    kind: 'novel',
    synopsis: '',
    wordGoal: null
  })
  let firstScene = 0
  for (let c = 1; c <= 60; c++) {
    const chapter = session.createNode({ kind: 'chapter', parentId: null, title: `Chapitre ${c}` })
    for (let s = 1; s <= 10; s++) {
      const scene = session.createNode({
        kind: 'scene',
        parentId: chapter.id,
        title: `Scène ${c}.${s}`
      })
      if (!firstScene) firstScene = scene.id
      const blocks = Array.from({ length: 5 }, (_, i) => paragraph(c * 100 + s * 10 + i))
      session.saveContent(scene.id, JSON.stringify({ type: 'doc', content: blocks }))
    }
  }
  const projectDir = session.dir
  session.close()

  const { app, page } = await launch(userDataDir)
  const timings: Record<string, number> = {}
  const time = async (label: string, action: () => Promise<void>): Promise<void> => {
    const t0 = Date.now()
    await action()
    timings[label] = Date.now() - t0
  }
  try {
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (() =>
        Promise.resolve({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
    }, projectDir)
    await time('ouverture du projet', async () => {
      await page.getByTestId('open-project').click()
      await expect(page.getByTestId('workspace')).toBeVisible()
      await expect(page.locator('[role="treeitem"]').first()).toBeVisible()
    })

    await time('première scène (éditeur)', async () => {
      await page.locator('[role="treeitem"]', { hasText: 'Scène 1.1' }).first().click()
      await expect(page.getByTestId('editor-content')).toBeVisible()
    })

    await time('frappe', async () => {
      await page.getByTestId('editor-content').click()
      await page.keyboard.press('Control+End')
      await page.keyboard.type('Une phrase écrite dans un grand roman.', { delay: 0 })
      await expect(page.getByTestId('editor-content')).toContainText('grand roman')
    })

    for (const view of ['cards', 'outline', 'manuscript'] as const) {
      await time(`vue ${view}`, async () => {
        await page.getByTestId(`view-${view}`).click()
        const target = { cards: 'corkboard', outline: 'outline-table', manuscript: 'manuscript' }[
          view
        ]
        await expect(page.getByTestId(target)).toBeVisible({ timeout: 30_000 })
      })
    }
    await page.getByTestId('view-write').click()

    await time('section Monde', async () => {
      await page.getByTestId('nav-monde').click()
      await expect(page.getByTestId('section-title')).toHaveText('Monde')
    })
    await time('section Statistiques', async () => {
      await page.getByTestId('nav-statistiques').click()
      await expect(page.getByTestId('section-title')).toHaveText('Statistiques')
    })
    console.log(JSON.stringify(timings))
    // Mesuré : ≈ 0,5 s pour ouvrir, 0,1 s pour une vue, 0,6 s pour le manuscrit continu.
    for (const [label, ms] of Object.entries(timings)) {
      expect(ms, label).toBeLessThan(8_000)
    }
  } finally {
    await app.close()
  }
})
