// @vitest-environment node
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { openDatabase } from '../../../src/main/data/database'
import { LATEST_VERSION, MIGRATIONS, migrate } from '../../../src/main/data/migrations'
import { ProjectSession } from '../../../src/main/data/project-session'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

function create(): ProjectSession {
  return ProjectSession.create(tmpDir(), SAMPLE_PROJECT, {
    now: () => new Date('2026-05-01T10:00:00Z')
  })
}

function errorCode(fn: () => unknown): string | null {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : 'other'
  }
  return null
}

function scene(session: ProjectSession, text: string, title = 'Scène'): number {
  const node = session.createNode({ kind: 'scene', parentId: null, title })
  session.saveContent(node.id, docOf(text))
  return node.id
}

/** Document dont un passage est lié à une fiche (marque « mention »). */
function linkedDoc(before: string, name: string, entityId: number, after: string): string {
  return JSON.stringify({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: before },
          { type: 'text', text: name, marks: [{ type: 'mention', attrs: { entityId } }] },
          { type: 'text', text: after }
        ]
      }
    ]
  })
}

function characters(session: ProjectSession): number {
  const world = session.getWorld()
  return world.categories.find((c) => c.kind === 'character')!.id
}

function addCharacter(session: ProjectSession, name: string): number {
  const change = session.createEntity({
    categoryId: characters(session),
    name,
    parentId: null
  }).value
  return change.focusId!
}

describe('migration v5 : Monde', () => {
  it('crée les trois catégories par défaut avec leur questionnaire, sans toucher aux données', () => {
    const db = openDatabase(join(tmpDir(), 'old.db'))
    migrate(db, MIGRATIONS.slice(0, 4))
    db.exec(
      `INSERT INTO node (kind, position, title, created_at, updated_at) VALUES ('scene', 0, 'Ancienne', 'x', 'x')`
    )
    migrate(db)
    expect(LATEST_VERSION).toBeGreaterThanOrEqual(5)
    const rows = db
      .prepare('SELECT kind, name, questions FROM entity_category ORDER BY position')
      .all() as Array<{
      kind: string
      name: string
      questions: string
    }>
    expect(rows.map((r) => [r.kind, r.name])).toEqual([
      ['character', 'Personnages'],
      ['place', 'Lieux'],
      ['object', 'Objets']
    ])
    expect(JSON.parse(rows[0]!.questions)).toHaveLength(12)
    expect((db.prepare('SELECT title FROM node').get() as { title: string }).title).toBe('Ancienne')
    db.close()
  })

  it('un nouveau projet a ses catégories', () => {
    const session = create()
    expect(session.getWorld().categories.map((c) => c.kind)).toEqual([
      'character',
      'place',
      'object'
    ])
    session.close()
  })
})

describe('fiches', () => {
  it('crée, renomme, nettoie les noms et refuse un nom vide', () => {
    const session = create()
    const id = addCharacter(session, '  Aldéran   de  Brume ')
    expect(session.getEntity(id).name).toBe('Aldéran de Brume')
    expect(
      errorCode(() =>
        session.createEntity({ categoryId: characters(session), name: ' ', parentId: null })
      )
    ).toBe('invalid-input')
    session.updateEntity(id, { name: 'Aldéran', aliases: ['Al', 'Aldéran', ' Al ', ''] })
    const entity = session.getEntity(id)
    expect(entity.name).toBe('Aldéran')
    expect(entity.aliases).toEqual(['Al'])
    expect(errorCode(() => session.updateEntity(id, { name: '' }))).toBe('invalid-input')
    session.close()
  })

  it('fusionne les champs et les réponses, refuse les clés inconnues', () => {
    const session = create()
    const id = addCharacter(session, 'Maëlle')
    session.updateEntity(id, { fields: { age: '34 ans' } })
    session.updateEntity(id, { fields: { fears: 'Le feu' } })
    const category = session.getWorld().categories.find((c) => c.kind === 'character')!
    session.updateEntity(id, { answers: { [category.questions[0]!.id]: 'Au bord de la mer.' } })
    const entity = session.getEntity(id)
    expect(entity.fields).toEqual({ age: '34 ans', fears: 'Le feu' })
    expect(Object.values(entity.answers)).toEqual(['Au bord de la mer.'])
    expect(errorCode(() => session.updateEntity(id, { fields: { atmosphere: 'x' } }))).toBe(
      'invalid-input'
    )
    expect(errorCode(() => session.updateEntity(id, { answers: { q999: 'x' } }))).toBe(
      'invalid-input'
    )
    session.close()
  })

  it('hiérarchie : même catégorie, pas de boucle', () => {
    const session = create()
    const place = session.getWorld().categories.find((c) => c.kind === 'place')!.id
    const make = (name: string, parentId: number | null): number =>
      session.createEntity({ categoryId: place, name, parentId }).value.focusId!
    const pays = make('Aval', null)
    const ville = make('Port-Brume', pays)
    expect(session.getWorld().entities.find((e) => e.id === ville)!.parentId).toBe(pays)
    expect(errorCode(() => session.updateEntity(pays, { parentId: ville }))).toBe(
      'invalid-hierarchy'
    )
    expect(errorCode(() => session.updateEntity(pays, { parentId: pays }))).toBe(
      'invalid-hierarchy'
    )
    const perso = addCharacter(session, 'Marc')
    expect(errorCode(() => session.updateEntity(perso, { parentId: pays }))).toBe(
      'invalid-hierarchy'
    )
    session.close()
  })

  it('catégories : création, doublon, suppression seulement si vide', () => {
    const session = create()
    const created = session.createWorldCategory('Créatures', 'Créature', '#aa5599')
    const id = created.focusId!
    expect(errorCode(() => session.createWorldCategory('créatures', 'x', '#aa5599'))).toBe(
      'label-exists'
    )
    session.createEntity({ categoryId: id, name: 'Griffon', parentId: null })
    expect(errorCode(() => session.deleteWorldCategory(id))).toBe('category-not-empty')
    expect(errorCode(() => session.deleteWorldCategory(characters(session)))).toBe('invalid-input')
    const griffon = session.getWorld().entities[0]!.id
    session.trashEntity(griffon)
    expect(errorCode(() => session.deleteWorldCategory(id))).toBe('category-not-empty')
    session.purgeEntity(griffon)
    session.deleteWorldCategory(id)
    expect(session.getWorld().categories).toHaveLength(3)
    session.close()
  })

  it('retirer une question emporte ses réponses, après une sauvegarde', () => {
    const session = create()
    const id = addCharacter(session, 'Maëlle')
    const category = session.getWorld().categories.find((c) => c.kind === 'character')!
    const [first, second] = category.questions
    session.updateEntity(id, { answers: { [first!.id]: 'a', [second!.id]: 'b' } })
    const before = session.listBackups().length
    session.updateWorldCategory(category.id, {
      questions: [second!, { id: 'q50', label: 'Nouvelle ?' }]
    })
    expect(session.getEntity(id).answers).toEqual({ [second!.id]: 'b' })
    expect(session.listBackups().length).toBeGreaterThan(before)
    const updated = session.getWorld().categories.find((c) => c.kind === 'character')!
    expect(updated.questions.map((q) => q.id)).toEqual([second!.id, 'q50'])
    session.close()
  })

  it('corbeille : restauration, suppression définitive seulement depuis la corbeille', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    expect(errorCode(() => session.purgeEntity(id))).toBe('invalid-input')
    session.trashEntity(id)
    expect(session.getWorld().entities[0]!.trashed).toBe(true)
    session.restoreEntity(id)
    expect(session.getWorld().entities[0]!.trashed).toBe(false)
    session.trashEntity(id)
    session.purgeEntity(id)
    expect(session.getWorld().entities).toHaveLength(0)
    session.close()
  })
})

describe('relations', () => {
  it('ajoute, renomme, supprime ; refuse soi-même et les doublons', () => {
    const session = create()
    const a = addCharacter(session, 'Anne')
    const b = addCharacter(session, 'Bruno')
    session.addEntityRelation(a, b, 'sœur de')
    expect(errorCode(() => session.addEntityRelation(a, b, 'sœur de'))).toBe('already-exists')
    expect(errorCode(() => session.addEntityRelation(a, a, 'x'))).toBe('invalid-input')
    session.addEntityRelation(b, a, 'frère de')
    const [first] = session.getWorld().relations
    session.updateEntityRelation(first!.id, 'cousine de')
    expect(session.getWorld().relations[0]!.label).toBe('cousine de')
    session.removeEntityRelation(first!.id)
    expect(session.getWorld().relations).toHaveLength(1)
    session.close()
  })

  it('disparaissent avec la fiche supprimée définitivement', () => {
    const session = create()
    const a = addCharacter(session, 'Anne')
    const b = addCharacter(session, 'Bruno')
    session.addEntityRelation(a, b, 'amie de')
    session.trashEntity(b)
    session.purgeEntity(b)
    expect(session.getWorld().relations).toHaveLength(0)
    session.close()
  })
})

describe('mentions : liens entre fiches et scènes', () => {
  it('détecte le nom et les surnoms comme mots entiers, en respectant la casse', () => {
    const session = create()
    const id = addCharacter(session, 'Aldéran')
    session.updateEntity(id, { aliases: ['le comte'] })
    const s = scene(
      session,
      'Aldéran entra. « Aldérande ? » Le comte sourit, le comte d’Aldéran aussi. aldéran'
    )
    const occ = session.getEntityOccurrences(id)
    expect(occ).toHaveLength(1)
    expect(occ[0]).toMatchObject({ nodeId: s, found: 3, linked: 0, manual: false })
    expect(session.getWorld().entities[0]!.scenes).toBe(1)
    session.close()
  })

  it('trouve une fiche créée après coup (le texte existait déjà)', () => {
    const session = create()
    scene(session, 'Maëlle ouvrit la porte.')
    const id = addCharacter(session, 'Maëlle')
    expect(session.getEntityOccurrences(id)[0]!.found).toBe(1)
    session.close()
  })

  it('suit le nom : renommer recalcule, un surnom compte aussi', () => {
    const session = create()
    const id = addCharacter(session, 'Maëlle')
    scene(session, 'Maëlle et Mae parlent.')
    expect(session.getEntityOccurrences(id)[0]!.found).toBe(1)
    session.updateEntity(id, { aliases: ['Mae'] })
    expect(session.getEntityOccurrences(id)[0]!.found).toBe(2)
    session.updateEntity(id, { name: 'Maëlis' })
    expect(session.getEntityOccurrences(id)[0]!.found).toBe(1)
    session.close()
  })

  it('compte les liens @ séparément et même si le texte diffère du nom', () => {
    const session = create()
    const id = addCharacter(session, 'Aldéran')
    const node = session.createNode({ kind: 'scene', parentId: null, title: 'S' })
    session.saveContent(node.id, linkedDoc('Voici ', 'le vieux comte', id, ' qui rit.'))
    const [occ] = session.getEntityOccurrences(id)
    expect(occ).toMatchObject({ linked: 1, found: 0 })
    expect(session.getSceneEntities(node.id)).toEqual([
      { entityId: id, linked: 1, found: 0, manual: false }
    ])
    session.close()
  })

  it('un lien vers une fiche supprimée ou inconnue est ignoré', () => {
    const session = create()
    const node = session.createNode({ kind: 'scene', parentId: null, title: 'S' })
    addCharacter(session, 'Marc')
    expect(() => session.saveContent(node.id, linkedDoc('', 'Fantôme', 999, ''))).not.toThrow()
    expect(session.getSceneEntities(node.id)).toEqual([])
    session.close()
  })

  it('« ne pas détecter » coupe la recherche dans le texte mais garde les liens @', () => {
    const session = create()
    const id = addCharacter(session, 'Rose')
    session.updateEntity(id, { detect: false })
    const node = session.createNode({ kind: 'scene', parentId: null, title: 'S' })
    session.saveContent(node.id, linkedDoc('Rose ', 'Rose', id, ' fleurit.'))
    expect(session.getEntityOccurrences(id)[0]).toMatchObject({ linked: 1, found: 0 })
    session.close()
  })

  it('présence indiquée à la main : conservée à l’enregistrement, retirable', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const node = session.createNode({ kind: 'scene', parentId: null, title: 'S' })
    session.saveContent(node.id, docOf('Rien.'))
    session.setScenePresence(node.id, id, true)
    session.saveContent(node.id, docOf('Rien du tout.'))
    expect(session.getSceneEntities(node.id)).toEqual([
      { entityId: id, linked: 0, found: 0, manual: true }
    ])
    session.setScenePresence(node.id, id, false)
    expect(session.getSceneEntities(node.id)).toEqual([])
    session.close()
  })

  it('exclut les scènes à la corbeille et les fiches à la corbeille', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const a = scene(session, 'Marc rit.', 'A')
    scene(session, 'Marc pleure.', 'B')
    expect(session.getWorld().entities[0]!.scenes).toBe(2)
    session.trashNode(a)
    expect(session.getWorld().entities[0]!.scenes).toBe(1)
    expect(session.getEntityOccurrences(id)).toHaveLength(1)
    session.trashEntity(id)
    const other = scene(session, 'Marc revient.', 'C')
    expect(session.getSceneEntities(other)).toEqual([])
    session.restoreEntity(id)
    expect(session.getSceneEntities(other)).toHaveLength(1)
    session.close()
  })

  it('une scène dupliquée a ses propres liens', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const s = scene(session, 'Marc rit.')
    const copy = session.duplicateNode(s, 'Copie').focusId!
    expect(session.getSceneEntities(copy)).toHaveLength(1)
    expect(session.getWorld().entities.find((e) => e.id === id)!.scenes).toBe(2)
    session.close()
  })

  it('les occurrences suivent l’ordre du plan avec le fil d’Ariane', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const chapter = session.createNode({ kind: 'chapter', parentId: null, title: 'Chapitre 1' })
    const second = session.createNode({ kind: 'scene', parentId: chapter.id, title: 'Deux' })
    const first = session.createNode({ kind: 'scene', parentId: null, title: 'Un' })
    session.saveContent(second.id, docOf('Marc.'))
    session.saveContent(first.id, docOf('Marc.'))
    const occ = session.getEntityOccurrences(id)
    expect(occ.map((o) => o.title)).toEqual(['Deux', 'Un'])
    expect(occ[0]!.path).toBe('Chapitre 1')
    session.close()
  })

  it('survit à la fermeture et à la réouverture', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    scene(session, 'Marc rit.')
    const dir = session.dir
    session.close()
    const reopened = ProjectSession.open(dir)
    expect(reopened.getEntityOccurrences(id)).toHaveLength(1)
    reopened.close()
  })
})

describe('dictionnaire alimenté par le Monde', () => {
  const words = (session: ProjectSession): string[] =>
    session
      .listDictionaryWords()
      .filter((w) => w.source === 'world')
      .map((w) => w.word)
      .sort()

  it('ajoute les noms et surnoms, suit le renommage, retire à la corbeille', () => {
    const session = create()
    const created = session.createEntity({
      categoryId: characters(session),
      name: 'Xyzqorn',
      parentId: null
    })
    expect(created.dictionaryChanged).toBe(true)
    const id = created.value.focusId!
    expect(words(session)).toEqual(['Xyzqorn'])

    const renamed = session.updateEntity(id, { name: 'Xyzqorna', aliases: ['Zorn'] })
    expect(renamed.dictionaryChanged).toBe(true)
    expect(words(session)).toEqual(['Xyzqorna', 'Zorn'])

    // Un champ de texte ne touche pas au dictionnaire.
    expect(session.updateEntity(id, { notes: 'x' }).dictionaryChanged).toBe(false)

    session.trashEntity(id)
    expect(words(session)).toEqual([])
    session.restoreEntity(id)
    expect(words(session)).toEqual(['Xyzqorna', 'Zorn'])
    session.trashEntity(id)
    session.purgeEntity(id)
    expect(words(session)).toEqual([])
    session.close()
  })

  it('ne reprend pas à son compte un mot ajouté par l’auteur', () => {
    const session = create()
    session.addDictionaryWord('Xyzqorn')
    const id = addCharacter(session, 'Xyzqorn')
    expect(session.listDictionaryWords().map((w) => w.source)).toEqual(['user'])
    session.updateEntity(id, { name: 'Autre' })
    expect(session.listDictionaryWords().map((w) => [w.word, w.source])).toEqual([
      ['Autre', 'world'],
      ['Xyzqorn', 'user']
    ])
    session.close()
  })

  it('un nom composé donne une seule entrée (le moteur le découpe)', () => {
    const session = create()
    addCharacter(session, 'Anne de Bretagne')
    expect(words(session)).toEqual(['Anne de Bretagne'])
    session.close()
  })
})

describe('images de fiche', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64'
  )

  it('copie l’image dans le projet, remplace puis supprime proprement', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const source = join(tmpDir(), 'portrait.png')
    writeFileSync(source, PNG)

    const summary = session.setEntityImage(id, source)
    expect(summary.hasImage).toBe(true)
    const folder = join(session.dir, 'assets', 'world')
    expect(readdirSync(folder)).toHaveLength(1)
    expect(session.getEntityImageUrl(id)).toMatch(/^data:image\/png;base64,/)

    // Remplacer (même horloge fixe : même nom de fichier) : l'image reste, une seule.
    session.setEntityImage(id, source)
    expect(readdirSync(folder)).toHaveLength(1)
    expect(session.getEntityImageUrl(id)).toMatch(/^data:image\/png;base64,/)

    session.clearEntityImage(id)
    expect(readdirSync(folder)).toHaveLength(0)
    expect(session.getEntityImageUrl(id)).toBeNull()
    session.close()
  })

  it('refuse un fichier qui n’est pas une image reconnue (même nommé .png)', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const source = join(tmpDir(), 'faux.png')
    writeFileSync(source, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    expect(errorCode(() => session.setEntityImage(id, source))).toBe('invalid-input')
    expect(session.getEntity(id).hasImage).toBe(false)
    expect(
      existsSync(join(session.dir, 'assets', 'world'))
        ? readdirSync(join(session.dir, 'assets', 'world'))
        : []
    ).toHaveLength(0)
    session.close()
  })

  it('la suppression définitive d’une fiche efface son image', () => {
    const session = create()
    const id = addCharacter(session, 'Marc')
    const source = join(tmpDir(), 'p.png')
    writeFileSync(source, PNG)
    session.setEntityImage(id, source)
    session.trashEntity(id)
    session.purgeEntity(id)
    expect(readdirSync(join(session.dir, 'assets', 'world'))).toHaveLength(0)
    session.close()
  })
})
