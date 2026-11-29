import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launch, stubFolderDialog, treeOutline, treeRow, write } from './helpers'

// Parcours du Cartable (phase 4) dans l'application construite.

interface Context {
  app: ElectronApplication
  page: Page
  userDataDir: string
  projectsDir: string
}

// ── DIAGNOSTIC (CI) : durée de chaque étape et état de la page, en annotations GitHub ─────────────
// `cartable.spec › arborescence` se bloque parfois plus de 20 s sur le serveur Linux, à l'étape
// « duplication et renommage », sans message utile (le test dure ≈ 5 s d'habitude). En CI :
//  - une annotation donne la durée de chaque sous-étape ;
//  - si le test passe 24 s, une seconde annotation dit où il en est ET photographie la page (focus,
//    champ de renommage, menu ouvert, ligne sélectionnée, plan) pour voir ce qui manque.
// Sans effet hors CI. À retirer une fois la cause connue (PROGRESS.md, « Instabilité connue »).
const IN_CI = Boolean(process.env['CI'])
function notice(title: string, text: string): void {
  if (IN_CI) process.stdout.write('\n::notice title=' + title + '::' + text + '\n')
}

/** État observable de la page, en une ligne ; abandonné après 3 s si la page ne répond pas. */
async function snapshot(page: Page | null): Promise<string> {
  if (!page) return 'page indisponible'
  const read = page
    .evaluate(
      `(() => {
        const a = document.activeElement
        const selected = document.querySelector('[aria-selected="true"] .outline__title')
        const title = document.querySelector('[data-testid="scene-title"]')
        return JSON.stringify({
          focus: a ? a.tagName + '[' + (a.getAttribute('data-testid') || a.className || '') + ']' : null,
          champRenommage: Boolean(document.querySelector('[data-testid="outline-rename"]')),
          menuOuvert: Boolean(document.querySelector('[role="menu"]')),
          ligneSelectionnee: selected ? selected.textContent : null,
          titreDeScene: title ? title.value : null,
          plan: Array.from(document.querySelectorAll('[role="treeitem"] .outline__title')).map((e) => e.textContent)
        })
      })()`
    )
    .then((value) => String(value))
  const timeout = new Promise<string>((resolve) =>
    setTimeout(() => resolve('page NON RÉACTIVE (3 s)'), 3000)
  )
  return Promise.race([read, timeout]).catch((error: unknown) => 'erreur : ' + String(error))
}

function chrono(getPage: () => Page | null): { mark: (name: string) => void; done: () => void } {
  const t0 = Date.now()
  let last = t0
  const marks: string[] = []
  const watchdog = setTimeout(() => {
    const waiting = Date.now() - last
    void snapshot(getPage()).then((state) =>
      notice(
        'cartable LENT',
        '24 s écoulées ; étapes finies : ' +
          (marks.join(' ; ') || 'aucune') +
          ' ; en cours depuis ' +
          waiting +
          ' ms ; état de la page : ' +
          state
      )
    )
  }, 24_000)
  return {
    mark(name) {
      const now = Date.now()
      marks.push(name + ' ' + (now - last) + ' ms')
      last = now
    },
    done() {
      clearTimeout(watchdog)
      notice('cartable durées', 'total ' + (Date.now() - t0) + ' ms : ' + marks.join(' ; '))
    }
  }
}

async function withProject(title: string, body: (ctx: Context) => Promise<void>): Promise<void> {
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill(title)
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await body({ app, page, userDataDir, projectsDir })
  } finally {
    const closing = Date.now()
    await app.close().catch(() => undefined)
    notice('cartable fermeture', `app.close : ${Date.now() - closing} ms`)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
}

/**
 * Plan de départ : Chapitre 1 { Scène 1, Scène 2 }, Chapitre 2 { Scène 3 }. Les scènes sont
 * numérotées dans leur chapitre (le second chapitre recommence à « Scène 1 ») : la dernière est
 * renommée « Scène 3 » pour que les tests puissent désigner chaque scène sans ambiguïté.
 */
async function buildPlan(page: Page): Promise<void> {
  await page.getByTestId('add-chapter').click()
  await page.getByTestId('add-scene').click()
  await write(page, 'Premier texte.')
  await page.getByTestId('add-scene').click()
  await write(page, 'Deuxième texte.')
  await page.getByTestId('add-chapter').click()
  await page.getByTestId('add-scene').click()
  await write(page, 'Troisième texte.')
  expect(await treeOutline(page)).toEqual([
    'Chapitre 1',
    '-Scène 1',
    '-Scène 2',
    'Chapitre 2',
    '-Scène 1'
  ])
  await page.getByTestId('scene-title').fill('Scène 3')
  await page.getByTestId('scene-title').blur()
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
}

test('arborescence : création ciblée, glisser-déposer, clavier, duplication, corbeille', async () => {
  let currentPage: Page | null = null
  const clock = chrono(() => currentPage)
  try {
    await withProject('Plan test', async ({ page }) => {
      currentPage = page
      clock.mark('démarrage du projet')
      await buildPlan(page)
      clock.mark('plan construit')
      expect(await treeOutline(page)).toEqual([
        'Chapitre 1',
        '-Scène 1',
        '-Scène 2',
        'Chapitre 2',
        '-Scène 3'
      ])

      // Glisser-déposer : Scène 3 dans le Chapitre 1, avant la Scène 2.
      await treeRow(page, 'Scène 3').dragTo(treeRow(page, 'Scène 2'), {
        targetPosition: { x: 40, y: 2 }
      })
      await expect
        .poll(() => treeOutline(page))
        .toEqual(['Chapitre 1', '-Scène 1', '-Scène 3', '-Scène 2', 'Chapitre 2'])
      clock.mark('glisser-déposer 1')

      // Clavier : Alt+↓ descend la scène sélectionnée.
      await treeRow(page, 'Scène 3').click()
      await page.getByTestId('outline-list').press('Alt+ArrowDown')
      await expect
        .poll(() => treeOutline(page))
        .toEqual(['Chapitre 1', '-Scène 1', '-Scène 2', '-Scène 3', 'Chapitre 2'])

      clock.mark('clavier Alt+↓')

      // Une hiérarchie impossible est refusée : un chapitre ne se dépose pas dans une scène.
      const before = await treeOutline(page)
      await treeRow(page, 'Chapitre 2').dragTo(treeRow(page, 'Scène 2'), {
        targetPosition: { x: 40, y: 10 }
      })
      expect(await treeOutline(page)).toEqual(before)

      // Une scène déposée sur une partie (qui ne peut pas l'accueillir) se place à côté, à la racine.
      await page.getByTestId('add-part').click()
      await treeRow(page, 'Scène 1').dragTo(treeRow(page, 'Partie 1'), {
        targetPosition: { x: 40, y: 10 }
      })
      await expect
        .poll(() => treeOutline(page))
        .toEqual(['Chapitre 1', '-Scène 2', '-Scène 3', 'Scène 1', 'Partie 1', 'Chapitre 2'])

      clock.mark('glisser-déposer 2 et 3')

      // Menu contextuel : dupliquer Scène 2 (le texte est copié).
      await treeRow(page, 'Scène 2').click({ button: 'right' })
      clock.mark('clic droit')
      await page.getByTestId('menu-duplicate').click()
      clock.mark('« Dupliquer » cliqué')
      await expect.poll(() => treeOutline(page)).toContain('-Scène 2 (copie)')
      clock.mark('copie dans le plan')
      await expect(page.getByTestId('editor-content')).toContainText('Deuxième texte.')
      clock.mark('éditeur affiche le texte')

      // Renommer avec F2.
      await page.getByTestId('outline-list').press('F2')
      clock.mark('F2')
      await page.getByTestId('outline-rename').fill('La copie')
      clock.mark('nom saisi')
      await page.keyboard.press('Enter')
      clock.mark('Entrée')
      await expect.poll(() => treeOutline(page)).toContain('-La copie')

      clock.mark('nom appliqué')

      // Corbeille : Suppr met à la corbeille, la sélection passe au voisin, on restaure.
      await page.getByTestId('outline-list').press('Delete')
      await expect.poll(() => treeOutline(page)).not.toContain('-La copie')
      await page.getByTestId('trash-toggle').click()
      await expect(page.getByTestId('trash-panel')).toContainText('La copie')
      await page.locator('[data-testid^="trash-restore-"]').first().click()
      await expect.poll(() => treeOutline(page)).toContain('-La copie')

      // Suppression définitive : confirmation obligatoire, annulable.
      await treeRow(page, 'La copie').click()
      await page.getByTestId('outline-list').press('Delete')
      await page.locator('[data-testid^="trash-purge-"]').first().click()
      await expect(page.getByTestId('confirm-dialog')).toBeVisible()
      await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Annuler' }).click()
      await expect(page.getByTestId('trash-panel')).toContainText('La copie')
      await page.locator('[data-testid^="trash-purge-"]').first().click()
      await page.getByTestId('confirm-ok').click()
      await expect(page.getByTestId('trash-panel')).toContainText('La corbeille est vide.')

      clock.mark('corbeille')

      // Repli d'un chapitre.
      await treeRow(page, 'Chapitre 1').getByRole('button', { name: 'Replier' }).click()
      expect(await treeOutline(page)).toEqual(['Chapitre 1', 'Scène 1', 'Partie 1', 'Chapitre 2'])
      clock.mark('repli')
    })
  } finally {
    clock.done()
  }
})

test('fiche, statuts, étiquettes, cartes, plan filtré et manuscrit continu', async () => {
  await withProject('Fiche test', async ({ page }) => {
    await buildPlan(page)

    // Fiche de la Scène 3 (sélectionnée) : statut, point de vue, synopsis.
    await page.getByTestId('sheet-status').selectOption({ label: 'Premier jet' })
    await page.getByTestId('meta-pov').fill('Mara')
    await page.getByTestId('meta-synopsis').fill('Elle arrive au port.')
    await expect(page.locator('[data-testid^="tree-status-"]')).toHaveCount(1)

    // Statut personnalisé et étiquette.
    await page.getByTestId('manage-statuses').click()
    await page.getByTestId('label-new-name').fill('À réécrire')
    await page.getByTestId('label-add').click()
    await expect(page.locator('[data-testid^="label-row-"]')).toHaveCount(7)
    await expect(
      page
        .locator(
          '[data-testid^="label-row-"] input[type="text"], [data-testid^="label-row-"] input:not([type])'
        )
        .last()
    ).toHaveValue('À réécrire')
    await page.getByRole('button', { name: 'Terminé', exact: true }).click()
    await page.getByTestId('manage-tags').click()
    await page.getByTestId('label-new-name').fill('Flash-back')
    await page.getByTestId('label-add').click()
    await page.getByRole('button', { name: 'Terminé', exact: true }).click()
    await page.locator('[data-testid^="sheet-tag-"]').first().click()
    await expect(page.locator('[data-testid^="sheet-tag-"]').first()).toHaveAttribute(
      'aria-pressed',
      'true'
    )

    // Cartes : on voit les scènes du chapitre courant, le synopsis est modifiable sur la carte.
    await page.getByTestId('view-cards').click()
    await expect(page.getByTestId('cards')).toBeVisible()
    await expect(page.locator('[data-testid^="card-synopsis-"]')).toHaveCount(1)
    await expect(page.locator('[data-testid^="card-synopsis-"]').first()).toHaveValue(
      'Elle arrive au port.'
    )

    // Plan (tableau) : filtre par statut puis regroupement.
    await page.getByTestId('view-outline').click()
    await expect(page.getByTestId('outline-table')).toBeVisible()
    await expect(page.locator('tbody tr[data-testid^="row-"]')).toHaveCount(5)
    await page.getByTestId('filter-status').selectOption({ label: 'Premier jet' })
    await expect(page.locator('tbody tr[data-testid^="row-"]')).toHaveCount(1)
    await expect(page.locator('tbody tr[data-testid^="row-"]').first()).toContainText('Mara')
    await page.getByTestId('filter-reset').click()
    await page.getByTestId('group-by').selectOption({ label: 'Statut' })
    await expect(page.locator('[data-testid^="group-"]').first()).toBeVisible()

    // Manuscrit continu : tout le texte, dans l'ordre ; « Modifier » ouvre la scène.
    await page.getByTestId('group-by').selectOption({ label: 'Aucun regroupement' })
    await page.getByTestId('view-manuscript').click()
    const text = await page.getByTestId('manuscript').innerText()
    expect(text.indexOf('Premier texte.')).toBeGreaterThan(-1)
    expect(text.indexOf('Premier texte.')).toBeLessThan(text.indexOf('Deuxième texte.'))
    expect(text.indexOf('Deuxième texte.')).toBeLessThan(text.indexOf('Troisième texte.'))
    await page.locator('[data-testid^="ms-edit-"]').first().click()
    await expect(page.getByTestId('editor-content')).toContainText('Premier texte.')
  })
})

test('fusion, scission, instantané et persistance après réouverture', async () => {
  await withProject('Fusion test', async ({ page }) => {
    await buildPlan(page)

    // Fusion de la Scène 1 avec la Scène 2.
    await treeRow(page, 'Scène 1').click({ button: 'right' })
    await page.getByTestId('menu-merge').click()
    await expect(page.getByTestId('editor-content')).toContainText('Premier texte.')
    await expect(page.getByTestId('editor-content')).toContainText('Deuxième texte.')
    await expect(page.locator('[data-scene-break]')).toHaveCount(1)
    expect(await treeOutline(page)).not.toContain('-Scène 2')

    // Scission au curseur : on place le curseur juste avant « Deuxième ».
    await page.getByTestId('editor-content').click()
    await page.keyboard.press('Control+End')
    for (let i = 0; i < 'Deuxième texte.'.length; i++) await page.keyboard.press('ArrowLeft')
    await treeRow(page, 'Scène 1').click({ button: 'right' })
    // Le clic droit n'a pas bougé le curseur : l'éditeur garde sa sélection.
    await page.getByTestId('menu-split').click()
    await expect.poll(() => treeOutline(page)).toContain('-Scène 1 (suite)')
    await treeRow(page, 'Scène 1 (suite)').click()
    await expect(page.getByTestId('editor-content')).toContainText('Deuxième texte.')
    await expect(page.getByTestId('editor-content')).not.toContainText('Premier texte.')

    // Instantané, modification, comparaison, restauration.
    await page.getByTestId('snapshot-label').fill('Avant réécriture')
    await page.getByTestId('snapshot-take').click()
    await expect(page.getByTestId('snapshots-list')).toContainText('Avant réécriture')
    await write(page, ' Un ajout inutile.')
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
    await page.locator('[data-testid^="snapshot-compare-"]').first().click()
    await expect(page.getByTestId('snapshot-summary')).toContainText('1')
    await expect(page.getByTestId('diff-view')).toContainText('Un ajout inutile.')
    await page.getByTestId('snapshot-restore').click()
    await expect(page.getByTestId('editor-content')).not.toContainText('Un ajout inutile.')
    await expect(page.getByTestId('editor-content')).toContainText('Deuxième texte.')

    // Réouverture : structure, texte et instantanés conservés.
    await page.getByTestId('close-project').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Fusion test/ })
      .first()
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await expect
      .poll(() => treeOutline(page))
      .toEqual(['Chapitre 1', '-Scène 1', '-Scène 1 (suite)', 'Chapitre 2', '-Scène 3'])
    await treeRow(page, 'Scène 1 (suite)').click()
    await expect(page.getByTestId('editor-content')).toContainText('Deuxième texte.')
    await expect(page.getByTestId('snapshots-list')).toContainText('Avant réécriture')
  })
})
