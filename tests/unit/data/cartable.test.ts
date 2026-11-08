// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import type { NodeSummary } from '@shared/project'
import { openDatabase } from '../../../src/main/data/database'
import {
  getSchemaVersion,
  LATEST_VERSION,
  MIGRATIONS,
  migrate
} from '../../../src/main/data/migrations'
import { ProjectSession } from '../../../src/main/data/project-session'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : `autre: ${String(error)}`
  }
  return undefined
}

/** Horloge qui avance d'une seconde à chaque lecture : deux opérations n'ont jamais le même horodatage. */
function setup(): ProjectSession {
  let tick = Date.parse('2026-03-10T14:00:00')
  return ProjectSession.create(tmpDir(), SAMPLE_PROJECT, {
    now: () => new Date((tick += 1000))
  })
}

/** Titres des enfants actifs d'un parent, dans l'ordre. */
function titles(session: ProjectSession, parentId: number | null): string[] {
  return session
    .listNodes()
    .filter((n) => n.parentId === parentId && !n.trashed)
    .sort((a, b) => a.position - b.position)
    .map((n) => n.title)
}

function build(session: ProjectSession): {
  part: NodeSummary
  c1: NodeSummary
  c2: NodeSummary
  s1: NodeSummary
  s2: NodeSummary
  s3: NodeSummary
} {
  const part = session.createNode({ kind: 'part', parentId: null, title: 'P' })
  const c1 = session.createNode({ kind: 'chapter', parentId: part.id, title: 'C1' })
  const c2 = session.createNode({ kind: 'chapter', parentId: part.id, title: 'C2' })
  const s1 = session.createNode({ kind: 'scene', parentId: c1.id, title: 'S1' })
  const s2 = session.createNode({ kind: 'scene', parentId: c1.id, title: 'S2' })
  const s3 = session.createNode({ kind: 'scene', parentId: c2.id, title: 'S3' })
  return { part, c1, c2, s1, s2, s3 }
}

describe('migration v3', () => {
  it('migre une base v2 existante sans toucher à ses données', () => {
    const db = openDatabase(join(tmpDir(), 'old.db'))
    migrate(db, MIGRATIONS.slice(0, 2))
    expect(getSchemaVersion(db)).toBe(2)
    db.exec(
      `INSERT INTO project (id, title, created_at, updated_at) VALUES (1, 'T', 'x', 'x');
       INSERT INTO node (kind, position, title, synopsis, created_at, updated_at)
       VALUES ('scene', 0, 'Ancienne', 'résumé', 'x', 'x')`
    )
    migrate(db)
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    const row = db
      .prepare('SELECT title, synopsis, pov, location, story_date FROM node')
      .get() as Record<string, string>
    expect(row).toMatchObject({ title: 'Ancienne', synopsis: 'résumé', pov: '', location: '' })
    db.close()
  })
})

describe('création avec rang', () => {
  it('insère à la position demandée', () => {
    const session = setup()
    session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.createNode({ kind: 'scene', parentId: null, title: 'C' })
    session.createNode({ kind: 'scene', parentId: null, title: 'B', index: 1 })
    expect(titles(session, null)).toEqual(['A', 'B', 'C'])
    session.close()
  })
})

describe('déplacement', () => {
  it('réordonne parmi les frères (rang final)', () => {
    const session = setup()
    const { c1, s1, s2 } = build(session)
    session.moveNode(s2.id, c1.id, 0)
    expect(titles(session, c1.id)).toEqual(['S2', 'S1'])
    session.moveNode(s2.id, c1.id, 1)
    expect(titles(session, c1.id)).toEqual(['S1', 'S2'])
    expect(s1.id).toBeGreaterThan(0)
    session.close()
  })

  it('change de parent et referme le trou chez l’ancien parent', () => {
    const session = setup()
    const { c1, c2, s1 } = build(session)
    session.moveNode(s1.id, c2.id, 0)
    expect(titles(session, c1.id)).toEqual(['S2'])
    expect(titles(session, c2.id)).toEqual(['S1', 'S3'])
    const positions = session
      .listNodes()
      .filter((n) => n.parentId === c1.id)
      .map((n) => n.position)
    expect(positions).toEqual([0])
    session.close()
  })

  it('refuse une hiérarchie invalide et les boucles', () => {
    const session = setup()
    const { part, c1, s1 } = build(session)
    expect(code(() => session.moveNode(s1.id, part.id, 0))).toBe('invalid-hierarchy')
    expect(code(() => session.moveNode(part.id, c1.id, 0))).toBe('invalid-hierarchy')
    expect(code(() => session.moveNode(c1.id, c1.id, 0))).toBe('invalid-hierarchy')
    expect(code(() => session.moveNode(999, null, 0))).toBe('node-not-found')
    session.close()
  })

  it('déplace un chapitre avec ses scènes', () => {
    const session = setup()
    const { part, c1 } = build(session)
    session.moveNode(c1.id, null, 0)
    expect(titles(session, null)).toEqual(['C1', 'P'])
    expect(titles(session, c1.id)).toEqual(['S1', 'S2'])
    expect(titles(session, part.id)).toEqual(['C2'])
    session.close()
  })
})

describe('duplication', () => {
  it('copie un chapitre, ses scènes, leur texte et leurs étiquettes, juste après l’original', () => {
    const session = setup()
    const { part, c1, s1 } = build(session)
    session.saveContent(s1.id, docOf('Un deux trois'))
    session.createTag('Flash-back', '#aabbcc')
    const tag = session.getTags()[0]
    expect(tag).toBeDefined()
    session.setNodeTags(s1.id, [tag!.id])
    const before = session.getProjectWordCount()

    const change = session.duplicateNode(c1.id, 'C1 (copie)')
    expect(titles(session, part.id)).toEqual(['C1', 'C1 (copie)', 'C2'])
    const copyId = change.focusId
    expect(copyId).not.toBeNull()
    const copyScenes = session.listNodes().filter((n) => n.parentId === copyId)
    expect(copyScenes.map((n) => n.title)).toEqual(['S1', 'S2'])
    const copiedScene = copyScenes[0]!
    expect(copiedScene.wordCount).toBe(3)
    expect(copiedScene.tagIds).toEqual([tag!.id])
    expect(session.getNode(copiedScene.id).contentJson).toBe(docOf('Un deux trois'))
    // Le texte copié compte dans le manuscrit mais n’est pas « écrit » aujourd’hui.
    expect(session.getProjectWordCount()).toBe(before + 3)
    expect(session.getTodayWords()).toBe(3)
    session.close()
  })

  it('garde le titre d’origine si aucun titre n’est fourni', () => {
    const session = setup()
    const { s1 } = build(session)
    session.duplicateNode(s1.id, '')
    expect(titles(session, s1.parentId)).toEqual(['S1', 'S1', 'S2'])
    session.close()
  })
})

describe('corbeille', () => {
  it('met un chapitre et ses scènes à la corbeille, hors du total de mots', () => {
    const session = setup()
    const { c1, s1, s2 } = build(session)
    session.saveContent(s1.id, docOf('un deux'))
    session.saveContent(s2.id, docOf('trois'))
    expect(session.getProjectWordCount()).toBe(3)
    session.trashNode(c1.id)
    const nodes = session.listNodes()
    expect(nodes.find((n) => n.id === s1.id)?.trashed).toBe(true)
    expect(nodes.find((n) => n.id === c1.id)?.trashed).toBe(true)
    expect(session.getProjectWordCount()).toBe(0)
    session.close()
  })

  it('restaure à l’emplacement d’origine avec ses scènes', () => {
    const session = setup()
    const { part, c1, s1 } = build(session)
    session.saveContent(s1.id, docOf('un deux'))
    session.trashNode(c1.id)
    expect(titles(session, part.id)).toEqual(['C2'])
    session.restoreNode(c1.id)
    expect(titles(session, part.id)).toEqual(['C1', 'C2'])
    expect(titles(session, c1.id)).toEqual(['S1', 'S2'])
    expect(session.getProjectWordCount()).toBe(2)
    session.close()
  })

  it('ne ressuscite pas une scène supprimée avant son chapitre', () => {
    const session = setup()
    const { c1, s1, s2 } = build(session)
    session.trashNode(s1.id)
    session.trashNode(c1.id)
    session.restoreNode(c1.id)
    const nodes = session.listNodes()
    expect(nodes.find((n) => n.id === s1.id)?.trashed).toBe(true)
    expect(nodes.find((n) => n.id === s2.id)?.trashed).toBe(false)
    session.close()
  })

  it('restaure à la racine si le parent est à la corbeille', () => {
    const session = setup()
    const { c2, s3 } = build(session)
    session.trashNode(s3.id)
    session.trashNode(c2.id)
    session.restoreNode(s3.id)
    const restored = session.listNodes().find((n) => n.id === s3.id)
    expect(restored).toMatchObject({ trashed: false, parentId: null })
    session.close()
  })

  it('interdit de créer ou déplacer dans la corbeille', () => {
    const session = setup()
    const { c2, s1 } = build(session)
    session.trashNode(c2.id)
    expect(code(() => session.createNode({ kind: 'scene', parentId: c2.id, title: 'x' }))).toBe(
      'invalid-hierarchy'
    )
    expect(code(() => session.moveNode(s1.id, c2.id, 0))).toBe('invalid-hierarchy')
    session.close()
  })

  it('supprime définitivement après une sauvegarde, avec descendants, étiquettes et instantanés', () => {
    const session = setup()
    const { c1, s1 } = build(session)
    session.createSnapshot(s1.id, 'v1')
    session.trashNode(c1.id)
    const backupsBefore = session.listBackups().length
    session.purgeNode(c1.id)
    expect(session.listNodes().some((n) => n.id === c1.id || n.id === s1.id)).toBe(false)
    expect(session.listBackups().length).toBeGreaterThan(backupsBefore)
    expect(session.searchNodeIds('S1')).toEqual([])
    session.close()
  })

  it('refuse de supprimer définitivement un élément qui n’est pas à la corbeille', () => {
    const session = setup()
    const { s1 } = build(session)
    expect(code(() => session.purgeNode(s1.id))).toBe('invalid-hierarchy')
    expect(session.listNodes().some((n) => n.id === s1.id)).toBe(true)
    session.close()
  })

  it('vide la corbeille sans toucher au reste', () => {
    const session = setup()
    const { c1, c2 } = build(session)
    session.trashNode(c1.id)
    session.emptyTrash()
    expect(session.listNodes().some((n) => n.id === c1.id)).toBe(false)
    expect(session.listNodes().some((n) => n.id === c2.id)).toBe(true)
    session.close()
  })
})

describe('fusion', () => {
  it('assemble deux scènes avec un séparateur, garde un instantané de chacune et met la seconde à la corbeille', () => {
    const session = setup()
    const { s1, s2 } = build(session)
    session.saveContent(s1.id, docOf('un deux'))
    session.saveContent(s2.id, docOf('trois'))
    const today = session.getTodayWords()

    const change = session.mergeWithNext(s1.id)
    expect(change.focusId).toBe(s1.id)
    expect(change.contentChanged).toBe(true)
    const merged = JSON.parse(session.getNode(s1.id).contentJson) as { content: { type: string }[] }
    expect(merged.content.map((b) => b.type)).toEqual(['paragraph', 'sceneBreak', 'paragraph'])
    expect(session.getNode(s1.id).wordCount).toBe(3)
    expect(session.listNodes().find((n) => n.id === s2.id)?.trashed).toBe(true)
    expect(session.getProjectWordCount()).toBe(3)
    expect(session.listSnapshots(s1.id)).toHaveLength(1)
    expect(session.listSnapshots(s2.id)).toHaveLength(1)
    // Fusionner n’est pas écrire : le journal du jour ne bouge pas.
    expect(session.getTodayWords()).toBe(today)
    session.close()
  })

  it('n’ajoute pas de séparateur quand un côté est vide', () => {
    const session = setup()
    const { s1 } = build(session)
    session.saveContent(s1.id, docOf('un deux'))
    session.mergeWithNext(s1.id)
    expect(session.getNode(s1.id).contentJson).toBe(docOf('un deux'))
    session.close()
  })

  it('regroupe synopsis et étiquettes', () => {
    const session = setup()
    const { s1, s2 } = build(session)
    session.createTag('A', '#111111')
    session.createTag('B', '#222222')
    const [a, b] = session.getTags()
    session.setNodeTags(s1.id, [a!.id])
    session.setNodeTags(s2.id, [b!.id])
    session.updateNodeMeta(s1.id, { synopsis: 'Début' })
    session.updateNodeMeta(s2.id, { synopsis: 'Suite' })
    session.mergeWithNext(s1.id)
    const merged = session.listNodes().find((n) => n.id === s1.id)!
    expect(merged.synopsis).toBe('Début\n\nSuite')
    expect(merged.tagIds.sort()).toEqual([a!.id, b!.id].sort())
    session.close()
  })

  it('fusionne deux chapitres : les scènes du second passent à la suite', () => {
    const session = setup()
    const { c1, c2 } = build(session)
    session.mergeWithNext(c1.id)
    expect(titles(session, c1.id)).toEqual(['S1', 'S2', 'S3'])
    expect(session.listNodes().find((n) => n.id === c2.id)?.trashed).toBe(true)
    session.close()
  })

  it('refuse sans suivant du même type', () => {
    const session = setup()
    const { s2, c2 } = build(session)
    expect(code(() => session.mergeWithNext(s2.id))).toBe('nothing-to-merge')
    expect(code(() => session.mergeWithNext(c2.id))).toBe('nothing-to-merge')
    session.close()
  })
})

describe('scission', () => {
  it('répartit le texte en deux scènes sans changer le total de mots', () => {
    const session = setup()
    const { c1, s1 } = build(session)
    session.updateNodeMeta(s1.id, { pov: 'Mara', location: 'Aval' })
    session.saveContent(s1.id, docOf('un deux trois quatre'))
    const today = session.getTodayWords()

    const change = session.splitScene({
      id: s1.id,
      beforeJson: docOf('un deux'),
      afterJson: docOf('trois quatre'),
      title: 'S1b'
    })
    expect(titles(session, c1.id)).toEqual(['S1', 'S1b', 'S2'])
    expect(session.getNode(s1.id).wordCount).toBe(2)
    const created = session.listNodes().find((n) => n.id === change.focusId)!
    expect(created).toMatchObject({ wordCount: 2, pov: 'Mara', location: 'Aval' })
    expect(session.getProjectWordCount()).toBe(4)
    expect(session.getTodayWords()).toBe(today)
    // L’état d’avant la scission est conservé.
    const [snap] = session.listSnapshots(s1.id)
    expect(snap).toMatchObject({ reason: 'before-split', wordCount: 4 })
    expect(session.getSnapshot(snap!.id).contentJson).toBe(docOf('un deux trois quatre'))
    session.close()
  })

  it('accepte une partie vide et refuse un contenu invalide', () => {
    const session = setup()
    const { s1 } = build(session)
    session.saveContent(s1.id, docOf('un'))
    session.splitScene({
      id: s1.id,
      beforeJson: docOf('un'),
      afterJson: '{"type":"doc"}',
      title: ''
    })
    expect(
      code(() => session.splitScene({ id: s1.id, beforeJson: 'x', afterJson: 'y', title: '' }))
    ).toBe('invalid-input')
    session.close()
  })

  it('refuse de scinder un chapitre', () => {
    const session = setup()
    const { c1 } = build(session)
    expect(
      code(() =>
        session.splitScene({ id: c1.id, beforeJson: docOf('a'), afterJson: docOf('b'), title: '' })
      )
    ).toBe('invalid-hierarchy')
    session.close()
  })
})

describe('fiche (synopsis, notes, métadonnées, statut)', () => {
  it('enregistre seulement les champs fournis', () => {
    const session = setup()
    const { s1 } = build(session)
    const status = session.getStatuses()[2]!
    session.updateNodeMeta(s1.id, {
      synopsis: 'Elle arrive.',
      notes: 'Penser à la pluie',
      pov: 'Mara',
      location: 'Port',
      storyDate: '12 mars',
      statusId: status.id
    })
    session.updateNodeMeta(s1.id, { pov: 'Joris' })
    const node = session.listNodes().find((n) => n.id === s1.id)!
    expect(node).toMatchObject({
      synopsis: 'Elle arrive.',
      pov: 'Joris',
      location: 'Port',
      storyDate: '12 mars',
      statusId: status.id
    })
    expect(session.getNodeNotes(s1.id)).toBe('Penser à la pluie')
    expect(session.getNode(s1.id).notes).toBe('Penser à la pluie')
    session.close()
  })

  it('retrouve le synopsis et les notes par la recherche plein texte', () => {
    const session = setup()
    const { s1 } = build(session)
    session.updateNodeMeta(s1.id, { synopsis: 'Un naufrage', notes: 'évoquer la tempête' })
    expect(session.searchNodeIds('naufrage')).toEqual([s1.id])
    expect(session.searchNodeIds('tempete')).toEqual([s1.id])
    session.close()
  })

  it('refuse un statut inconnu', () => {
    const session = setup()
    const { s1 } = build(session)
    expect(code(() => session.updateNodeMeta(s1.id, { statusId: 999 }))).toBe('status-not-found')
    session.close()
  })
})

describe('statuts personnalisables', () => {
  it('crée, renomme, recolore, réordonne et supprime', () => {
    const session = setup()
    const { s1 } = build(session)
    let change = session.createStatus('À relire', '#112233')
    const created = change.statuses.at(-1)!
    expect(created).toMatchObject({ name: 'À relire', color: '#112233', position: 6 })

    change = session.updateStatus(created.id, { name: 'À relire vite', color: '#445566' })
    expect(change.statuses.find((s) => s.id === created.id)).toMatchObject({
      name: 'À relire vite',
      color: '#445566'
    })

    const ids = change.statuses.map((s) => s.id).reverse()
    change = session.reorderStatuses(ids)
    expect(change.statuses.map((s) => s.id)).toEqual(ids)

    session.updateNodeMeta(s1.id, { statusId: created.id })
    change = session.deleteStatus(created.id)
    expect(change.statuses).toHaveLength(6)
    // Le statut disparaît, jamais l’élément.
    expect(change.nodes.find((n) => n.id === s1.id)?.statusId).toBeNull()
    session.close()
  })

  it('refuse un ordre incomplet et les statuts inconnus', () => {
    const session = setup()
    expect(code(() => session.reorderStatuses([1, 2]))).toBe('invalid-input')
    expect(code(() => session.deleteStatus(999))).toBe('status-not-found')
    expect(code(() => session.updateStatus(999, { name: 'x' }))).toBe('status-not-found')
    session.close()
  })
})

describe('étiquettes', () => {
  it('crée, assigne, renomme et supprime sans toucher aux éléments', () => {
    const session = setup()
    const { s1, s2 } = build(session)
    session.createTag('Intrigue', '#abcdef')
    session.createTag('Humour', '#fedcba')
    const [t1, t2] = session.getTags()
    session.setNodeTags(s1.id, [t1!.id, t2!.id])
    session.setNodeTags(s2.id, [t2!.id])
    expect(session.listNodes().find((n) => n.id === s1.id)?.tagIds).toEqual([t1!.id, t2!.id])

    const renamed = session.updateTag(t1!.id, { name: 'Intrigue B' })
    expect(renamed.tags[0]?.name).toBe('Intrigue B')

    const removed = session.deleteTag(t2!.id)
    expect(removed.tags).toHaveLength(1)
    expect(removed.nodes.find((n) => n.id === s1.id)?.tagIds).toEqual([t1!.id])
    expect(removed.nodes.find((n) => n.id === s2.id)?.tagIds).toEqual([])
    session.close()
  })

  it('refuse un doublon (casse ignorée) et une étiquette inconnue', () => {
    const session = setup()
    const { s1 } = build(session)
    session.createTag('Intrigue', '#abcdef')
    expect(code(() => session.createTag('INTRIGUE', '#000000'))).toBe('label-exists')
    expect(code(() => session.setNodeTags(s1.id, [999]))).toBe('tag-not-found')
    session.close()
  })
})

describe('instantanés', () => {
  it('conserve le texte d’une scène et le restaure en gardant l’état précédent', () => {
    const session = setup()
    const { s1 } = build(session)
    session.saveContent(s1.id, docOf('version un'))
    const snap = session.createSnapshot(s1.id, 'Avant réécriture')
    expect(snap).toMatchObject({ label: 'Avant réécriture', reason: 'manual', wordCount: 2 })

    session.saveContent(s1.id, docOf('une version toute différente'))
    const today = session.getTodayWords()
    const result = session.restoreSnapshot(snap.id)
    expect(result.wordCount).toBe(2)
    expect(session.getNode(s1.id).contentJson).toBe(docOf('version un'))
    // Restaurer n’est pas écrire.
    expect(session.getTodayWords()).toBe(today)

    const list = session.listSnapshots(s1.id)
    expect(list.map((s) => s.reason).sort()).toEqual(['before-restore', 'manual'])
    const before = list.find((s) => s.reason === 'before-restore')!
    expect(session.getSnapshot(before.id).contentJson).toBe(docOf('une version toute différente'))
    session.close()
  })

  it('supprime un instantané et refuse les inconnus', () => {
    const session = setup()
    const { s1, c1 } = build(session)
    const snap = session.createSnapshot(s1.id, '')
    session.deleteSnapshot(snap.id)
    expect(session.listSnapshots(s1.id)).toEqual([])
    expect(code(() => session.getSnapshot(snap.id))).toBe('snapshot-not-found')
    expect(code(() => session.deleteSnapshot(snap.id))).toBe('snapshot-not-found')
    expect(code(() => session.createSnapshot(c1.id, ''))).toBe('invalid-hierarchy')
    session.close()
  })

  it('survit à la fermeture et à la réouverture', () => {
    const session = setup()
    const { s1 } = build(session)
    session.saveContent(s1.id, docOf('texte'))
    session.createSnapshot(s1.id, 'x')
    const dir = session.dir
    session.close()
    const reopened = ProjectSession.open(dir)
    expect(reopened.listSnapshots(s1.id)).toHaveLength(1)
    reopened.close()
  })
})

describe('manuscrit continu', () => {
  it('liste les éléments hors corbeille dans l’ordre de lecture, avec le texte des scènes', () => {
    const session = setup()
    const { c1, s1, s2 } = build(session)
    session.saveContent(s1.id, docOf('un'))
    session.trashNode(s2.id)
    const items = session.getManuscript()
    expect(items.map((i) => [i.title, i.depth])).toEqual([
      ['P', 0],
      ['C1', 1],
      ['S1', 2],
      ['C2', 1],
      ['S3', 2]
    ])
    expect(items.find((i) => i.id === s1.id)?.contentJson).toBe(docOf('un'))
    expect(items.find((i) => i.id === c1.id)?.contentJson).toBe('')
    session.close()
  })
})
