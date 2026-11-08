import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, stubFolderDialog, treeRow, write } from './helpers'

// Monde (phase 6) : fiches, mentions @, présence dans les scènes, dictionnaire du correcteur.

const ENGINE_TIMEOUT = 20_000

// Un PNG de 1×1 pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)

const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')

test('Monde : fiche, lien @, présence, apparitions, dictionnaire, réouverture', async () => {
  test.setTimeout(120_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const imageDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-img-'))
  const portrait = join(imageDir, 'portrait.png')
  writeFileSync(portrait, PNG)
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Le Monde')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()

    // ── Monde : état vide, puis création d'un personnage ──
    await page.getByTestId('nav-monde').click()
    await expect(page.getByTestId('world-empty')).toBeVisible()
    await page.getByTestId('world-new-name').fill('Xyzqorn')
    await page.getByTestId('world-create').click()
    await expect(page.getByTestId('entity-sheet')).toBeVisible()
    await expect(page.getByTestId('entity-name')).toHaveValue('Xyzqorn')
    await expect(page.getByTestId('world-row-1')).toContainText('Xyzqorn')

    // Champs de la fiche, surnom, questionnaire : enregistrés automatiquement.
    await page.getByTestId('entity-summary').fill('Protagoniste')
    await page.getByTestId('field-age').fill('41 ans')
    await page.getByTestId('field-fears').fill('Le feu')
    await page.getByTestId('answer-q1').fill('Une enfance au bord de la mer.')
    await page.getByTestId('alias-input').fill('le comte')
    await page.getByTestId('alias-input').press('Enter')
    await expect(page.getByText('le comte', { exact: true }).first()).toBeVisible()

    // Image : la boîte de dialogue native est remplacée, le fichier est copié dans le projet.
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = (() =>
        Promise.resolve({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog
    }, portrait)
    await page.getByTestId('entity-image-choose').click()
    await expect(page.getByTestId('entity-image').locator('img')).toBeVisible()
    const assets = join(projectsDir, 'Le Monde.imagina', 'assets', 'world')
    expect(readdirSync(assets)).toHaveLength(1)

    // Un second personnage et un lieu, reliés.
    await page.getByTestId('world-new-name').fill('Maëlle')
    await page.getByTestId('world-create').click()
    await expect(page.getByTestId('entity-name')).toHaveValue('Maëlle')
    await page.getByTestId('relation-target').selectOption({ label: 'Xyzqorn' })
    await page.getByTestId('relation-label').fill('sœur de')
    await page.getByTestId('relation-add').click()
    await expect(page.getByTestId('relation-row')).toContainText('Xyzqorn')
    await expect(page.getByTestId('relation-row').getByRole('textbox')).toHaveValue('sœur de')
    await page.getByTestId('world-new-category').selectOption({ label: 'Lieu' })
    await page.getByTestId('world-new-name').fill('Port-Brume')
    await page.getByTestId('world-create').click()
    await expect(page.getByTestId('entity-name')).toHaveValue('Port-Brume')
    await expect(page.getByTestId('questionnaire')).toHaveCount(0)

    // ── Cartable : une scène, le menu @ et le lien ──
    await page.getByTestId('nav-cartable').click()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Voici @Xyz')
    await expect(page.getByTestId('mention-menu')).toBeVisible()
    await expect(page.getByTestId('mention-option')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('mention-menu')).toHaveCount(0)
    await page.keyboard.type(' arriva à Port-Brume avec le comte.')

    const mention = page.locator('.ProseMirror .mention')
    await expect(mention).toHaveCount(1)
    await expect(mention).toHaveText('Xyzqorn')
    await saved(page)

    // Le nom d'une fiche n'est pas une faute : le dictionnaire du correcteur l'a reçu.
    await page.waitForTimeout(2500)
    await expect(page.locator('.gc--spelling').filter({ hasText: 'Xyzqorn' })).toHaveCount(0)
    await expect(page.locator('.gc--spelling').filter({ hasText: 'Brume' })).toHaveCount(0)

    // Panneau « Dans cette scène » : lien @, nom trouvé dans le texte (Port-Brume, « le comte »).
    const presence = page.getByTestId('scene-presence')
    const rows = presence.getByTestId('presence-row')
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: 'Xyzqorn' })).toContainText('1 lien @')
    // Le surnom « le comte » est aussi repéré dans le texte (2 mentions : nom lié + surnom).
    await expect(rows.filter({ hasText: 'Xyzqorn' })).toContainText('2 mentions')
    await expect(rows.filter({ hasText: 'Port-Brume' })).toBeVisible()
    await expect(rows.filter({ hasText: 'Maëlle' })).toHaveCount(0)

    // Présence indiquée à la main.
    await page.getByTestId('presence-add').selectOption({ label: 'Maëlle' })
    await expect(rows.filter({ hasText: 'Maëlle' })).toContainText('indiquée à la main')

    // Ctrl+clic sur le lien : la fiche s'ouvre dans le Monde.
    await mention.click({ modifiers: ['Control'] })
    await expect(page.getByTestId('entity-sheet')).toBeVisible()
    await expect(page.getByTestId('entity-name')).toHaveValue('Xyzqorn')
    await expect(page.getByTestId('field-age')).toHaveValue('41 ans')

    // Inspecteur du Monde : la scène apparaît, avec son lien ; un clic y ramène.
    const occurrence = page.getByTestId('world-occurrence')
    await expect(occurrence).toHaveCount(1)
    await expect(occurrence).toContainText('1 lien @')
    await occurrence.click()
    await expect(page.getByTestId('editor-content')).toContainText('arriva à Port-Brume')

    // Renommer la fiche ne touche pas au manuscrit (le lien garde son texte).
    await page.getByTestId('nav-monde').click()
    await page.getByTestId('world-row-1').click()
    await page.getByTestId('entity-name').fill('Xyzqorn le Grand')
    await page.getByTestId('entity-name').blur()
    await expect(page.getByTestId('world-row-1')).toContainText('Xyzqorn le Grand')
    await page.getByTestId('nav-cartable').click()
    await expect(page.locator('.ProseMirror .mention')).toHaveText('Xyzqorn')
    await saved(page)

    // ── Réouverture : tout est conservé ──
    await page.getByTestId('close-project').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await page
      .getByTestId('recent-list')
      .getByRole('button', { name: /Le Monde ouvert/ })
      .click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await treeRow(page, 'Scène 1').click()
    await expect(page.locator('.ProseMirror .mention')).toHaveText('Xyzqorn')
    await expect(page.getByTestId('scene-presence')).toContainText('Xyzqorn le Grand')
    await page.getByTestId('nav-monde').click()
    await page.getByTestId('world-row-1').click()
    await expect(page.getByTestId('field-fears')).toHaveValue('Le feu')
    await expect(page.getByTestId('answer-q1')).toHaveValue('Une enfance au bord de la mer.')
    await expect(page.getByTestId('entity-image').locator('img')).toBeVisible()

    // ── Corbeille : mise à la corbeille, le lien est signalé, restauration ──
    await page.getByTestId('entity-trash').click()
    await expect(page.getByTestId('world-row-1')).toHaveCount(0)
    await page.getByTestId('nav-cartable').click()
    await expect(page.locator('.ProseMirror .mention--missing')).toHaveText('Xyzqorn')
    await page.getByTestId('nav-monde').click()
    await page.getByText('Corbeille (1)').click()
    await page.getByTestId('world-restore-1').click()
    await expect(page.getByTestId('world-row-1')).toBeVisible()
    await expect(page.getByTestId('entity-sheet')).toBeVisible()
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
    rmSync(imageDir, { recursive: true, force: true })
  }
})

test('Monde : les noms des fiches ne sont pas signalés comme fautes', async () => {
  test.setTimeout(90_000)
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Dictionnaire')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()

    // Sans fiche : le nom inventé est souligné.
    await write(page, 'Zarvolkien dort. Je suit là.')
    const spelling = page.locator('.gc--spelling')
    await expect(spelling.filter({ hasText: 'Zarvolkien' })).toBeVisible({
      timeout: ENGINE_TIMEOUT
    })

    // Une fiche à ce nom : le soulignement disparaît, sans toucher aux autres remarques.
    await page.getByTestId('nav-monde').click()
    await page.getByTestId('world-new-name').fill('Zarvolkien')
    await page.getByTestId('world-create').click()
    await expect(page.getByTestId('entity-sheet')).toBeVisible()
    await page.getByTestId('nav-cartable').click()
    await expect(spelling.filter({ hasText: 'Zarvolkien' })).toHaveCount(0, {
      timeout: ENGINE_TIMEOUT
    })
    await expect(page.locator('.gc--grammar').filter({ hasText: 'suit' })).toBeVisible()

    // Le nom figure dans le dictionnaire du projet, venant du Monde.
    await page.getByTestId('grammar-open-dialog').click()
    await expect(page.getByTestId('grammar-words')).toContainText('Zarvolkien')
    await page.getByTestId('grammar-dialog-close').click()

    // La fiche à la corbeille : le nom redevient une faute.
    await page.getByTestId('nav-monde').click()
    await page.getByTestId('entity-trash').click()
    await page.getByTestId('nav-cartable').click()
    await expect(spelling.filter({ hasText: 'Zarvolkien' })).toBeVisible({
      timeout: ENGINE_TIMEOUT
    })
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(projectsDir, { recursive: true, force: true })
  }
})
