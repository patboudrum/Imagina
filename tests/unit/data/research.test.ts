// @vitest-environment node
import { existsSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { openDatabase } from '../../../src/main/data/database'
import { LATEST_VERSION, getSchemaVersion } from '../../../src/main/data/migrations'
import { ProjectSession } from '../../../src/main/data/project-session'
import {
  classifyFile,
  purgeExpiredAssets,
  resolveAssetPath
} from '../../../src/main/data/research-files'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'
import { makeDocx, makeZip, PDF, PNG } from './research-helpers'

registerTmpCleanup()

let clock = new Date('2026-05-01T10:00:00Z')
const now = (): Date => clock

function create(): ProjectSession {
  clock = new Date('2026-05-01T10:00:00Z')
  return ProjectSession.create(tmpDir(), SAMPLE_PROJECT, { now })
}

function errorCode(fn: () => unknown): string | null {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : 'other'
  }
  return null
}

function note(session: ProjectSession, title = 'Une note'): number {
  return session.createResearchItem({ kind: 'note', title, folderId: null }).focusId!
}

function importOne(
  session: ProjectSession,
  name: string,
  data: Uint8Array,
  folderId: number | null = null
): number {
  const result = session.importResearchFiles([{ name, data }], folderId)
  expect(result.failed).toBe(0)
  return result.change.focusId!
}

function files(session: ProjectSession, sub: string): string[] {
  const dir = join(session.dir, 'assets', sub)
  return existsSync(dir) ? readdirSync(dir) : []
}

describe('Recherche – schéma', () => {
  it('la migration 6 crée les tables, sur un projet neuf', () => {
    const session = create()
    const db = openDatabase(join(session.dir, 'project.db'))
    const names = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{
        name: string
      }>
    ).map((r) => r.name)
    for (const table of [
      'asset',
      'research_folder',
      'research_item',
      'research_item_tag',
      'research_link'
    ]) {
      expect(names).toContain(table)
    }
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    expect(LATEST_VERSION).toBeGreaterThanOrEqual(6)
    db.close()
    session.close()
  })

  it('un état vide est valide', () => {
    const session = create()
    expect(session.getResearch()).toEqual({ folders: [], items: [], links: [], focusId: null })
    session.close()
  })
})

describe('Recherche – dossiers', () => {
  it('crée, renomme, refuse un doublon (sans tenir compte de la casse), supprime sans perdre les documents', () => {
    const session = create()
    session.createResearchFolder('Histoire')
    let state = session.getResearch()
    const folder = state.folders[0]!
    expect(folder.name).toBe('Histoire')
    expect(errorCode(() => session.createResearchFolder('histoire'))).toBe('label-exists')

    session.renameResearchFolder(folder.id, 'Époque')
    expect(session.getResearch().folders[0]!.name).toBe('Époque')
    expect(errorCode(() => session.renameResearchFolder(999, 'X'))).toBe('folder-not-found')

    const id = session.createResearchItem({
      kind: 'note',
      title: 'N',
      folderId: folder.id
    }).focusId!
    expect(session.getResearch().items[0]!.folderId).toBe(folder.id)
    state = session.deleteResearchFolder(folder.id)
    expect(state.folders).toEqual([])
    expect(state.items.find((i) => i.id === id)!.folderId).toBeNull()
    session.close()
  })

  it('refuse un dossier inconnu à la création et à la modification', () => {
    const session = create()
    expect(
      errorCode(() => session.createResearchItem({ kind: 'note', title: 'x', folderId: 42 }))
    ).toBe('folder-not-found')
    const id = note(session)
    expect(errorCode(() => session.updateResearchItem(id, { folderId: 42 }))).toBe(
      'folder-not-found'
    )
    session.close()
  })
})

describe('Recherche – documents écrits', () => {
  it('crée une note, une adresse et une citation ; texte conservé tel que saisi', () => {
    const session = create()
    const a = note(session, 'Armes de siège')
    const b = session.createResearchItem({
      kind: 'url',
      title: 'Article',
      folderId: null,
      url: 'https://exemple.fr/a'
    }).focusId!
    const c = session.createResearchItem({
      kind: 'quote',
      title: 'Citation',
      folderId: null
    }).focusId!

    session.updateResearchItem(a, { body: '  Un trébuchet \n' })
    expect(session.getResearchDetail(a).body).toBe('  Un trébuchet \n')

    session.updateResearchItem(c, { body: 'Il faut cultiver notre jardin.', source: 'Voltaire' })
    const items = session.getResearch().items
    expect(items.find((i) => i.id === b)!.url).toBe('https://exemple.fr/a')
    const quote = items.find((i) => i.id === c)!
    expect(quote.source).toBe('Voltaire')
    expect(quote.excerpt).toBe('Il faut cultiver notre jardin.')
    session.close()
  })

  it('la liste légère ne contient que le début du texte', () => {
    const session = create()
    const id = note(session)
    session.updateResearchItem(id, { body: 'x'.repeat(5000) })
    expect(session.getResearch().items[0]!.excerpt).toHaveLength(300)
    expect(session.getResearchDetail(id).body).toHaveLength(5000)
    session.close()
  })

  it("« modifié le » n'avance que si une valeur change", () => {
    const session = create()
    const id = note(session)
    const created = session.getResearch().items[0]!.updatedAt
    clock = new Date('2026-05-02T10:00:00Z')
    session.updateResearchItem(id, { title: 'Une note' })
    expect(session.getResearch().items[0]!.updatedAt).toBe(created)
    session.updateResearchItem(id, { title: 'Autre titre' })
    expect(session.getResearch().items[0]!.updatedAt).toBe('2026-05-02T10:00:00.000Z')
    session.close()
  })

  it('un document inconnu est signalé', () => {
    const session = create()
    expect(errorCode(() => session.getResearchDetail(5))).toBe('research-not-found')
    expect(errorCode(() => session.updateResearchItem(5, { title: 'x' }))).toBe(
      'research-not-found'
    )
    expect(errorCode(() => session.trashResearchItem(5))).toBe('research-not-found')
    session.close()
  })
})

describe('Recherche – fichiers importés', () => {
  it('reconnaît le type au contenu et copie le fichier dans assets/research', () => {
    const session = create()
    const image = importOne(session, 'carte.PNG', PNG)
    const pdf = importOne(session, 'traité.pdf', PDF)
    const text = importOne(session, 'notes.txt', Buffer.from('Bonjour, élève.'))
    const markdown = importOne(session, 'plan.md', Buffer.from('# Titre\n\nTexte'))
    const docx = importOne(session, 'Armes.docx', makeDocx())
    const other = importOne(session, 'archive.bin', Buffer.from([1, 2, 3, 0, 5]))

    const byId = new Map(session.getResearch().items.map((i) => [i.id, i]))
    expect(byId.get(image)).toMatchObject({ kind: 'image', title: 'carte', fileName: 'carte.PNG' })
    expect(byId.get(pdf)).toMatchObject({ kind: 'pdf', title: 'traité' })
    expect(byId.get(text)!.kind).toBe('text')
    expect(byId.get(markdown)!.kind).toBe('text')
    expect(byId.get(docx)!.kind).toBe('docx')
    expect(byId.get(other)!.kind).toBe('file')
    expect(byId.get(image)!.fileSize).toBe(PNG.length)
    expect(files(session, 'research')).toHaveLength(6)
    session.close()
  })

  it("ne se fie pas à l'extension : un faux PNG, un faux DOCX et un binaire « .txt » restent des fichiers", () => {
    expect(classifyFile('photo.png', Buffer.from('pas une image')).kind).toBe('file')
    expect(classifyFile('faux.docx', Buffer.from('PK\u0003\u0004 rien')).kind).toBe('file')
    expect(
      classifyFile('zip.docx', makeZip([{ name: 'autre.xml', data: Buffer.from('x') }])).kind
    ).toBe('file')
    expect(classifyFile('binaire.txt', Buffer.from([0x41, 0, 0x42])).kind).toBe('file')
    // L'image est reconnue même avec un mauvais nom.
    expect(classifyFile('mauvais.txt', PNG).kind).toBe('image')
    // Un SVG n'est jamais affiché comme image (il peut contenir des scripts).
    expect(
      classifyFile('dessin.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')).kind
    ).toBe('file')
  })

  it('un nom de fichier ne peut pas désigner un chemin', () => {
    const session = create()
    const id = importOne(session, '../../../etc/passwd.txt', Buffer.from('texte'))
    const item = session.getResearch().items.find((i) => i.id === id)!
    expect(item.fileName).toBe('passwd.txt')
    expect(files(session, 'research')).toHaveLength(1)
    expect(files(session, 'research')[0]).toMatch(/^[0-9a-f-]{36}\.txt$/u)
    expect(resolveAssetPath(session.dir, 'research/../../project.db')).toBeNull()
    expect(resolveAssetPath(session.dir, '../project.db')).toBeNull()
    expect(resolveAssetPath(session.dir, 'research/x.txt')).toBeNull()
    session.close()
  })

  it('un fichier vide ou refusé n’empêche pas les suivants', () => {
    const session = create()
    const result = session.importResearchFiles(
      [
        { name: 'vide.txt', data: new Uint8Array(0) },
        { name: 'bon.png', data: PNG }
      ],
      null
    )
    expect(result.imported).toBe(1)
    expect(result.failed).toBe(1)
    expect(session.getResearch().items).toHaveLength(1)
    expect(files(session, 'research')).toHaveLength(1)
    session.close()
  })

  it('importe dans un dossier ; dossier inconnu refusé sans rien copier', () => {
    const session = create()
    session.createResearchFolder('Cartes')
    const folder = session.getResearch().folders[0]!.id
    const id = importOne(session, 'a.png', PNG, folder)
    expect(session.getResearch().items.find((i) => i.id === id)!.folderId).toBe(folder)
    expect(errorCode(() => session.importResearchFiles([{ name: 'b.png', data: PNG }], 77))).toBe(
      'folder-not-found'
    )
    expect(files(session, 'research')).toHaveLength(1)
    session.close()
  })

  it('importe depuis des chemins du disque (boîte de dialogue)', () => {
    const session = create()
    const dir = tmpDir()
    const paths = ['a.png', 'b.pdf', 'c.txt', 'd.txt', 'e.txt', 'f.txt'].map((name, i) => {
      const path = join(dir, name)
      writeFileSync(path, name.endsWith('png') ? PNG : name.endsWith('pdf') ? PDF : `texte ${i}`)
      return path
    })
    paths.push(join(dir, 'absent.txt'))
    const result = session.importResearchPaths(paths, null)
    expect(result.imported).toBe(6)
    expect(result.failed).toBe(1)
    expect(result.change.items).toHaveLength(6)
    session.close()
  })

  it('relit les octets du fichier', () => {
    const session = create()
    const id = importOne(session, 'carte.png', PNG)
    const file = session.getResearchFile(id)
    expect(file).toMatchObject({ kind: 'image', mime: 'image/png', name: 'carte.png' })
    expect(Buffer.from(file.data).equals(PNG)).toBe(true)
    expect(errorCode(() => session.getResearchFile(note(session)))).toBe('invalid-input')
    session.close()
  })
})

describe('Recherche – aperçus', () => {
  it('texte, Markdown et DOCX', () => {
    const session = create()
    const text = importOne(session, 'a.txt', Buffer.from('﻿Ligne 1\nLigne 2'))
    const markdown = importOne(session, 'b.md', Buffer.from('# Titre'))
    const docx = importOne(session, 'c.docx', makeDocx())

    expect(session.getResearchPreview(text)).toEqual({
      type: 'text',
      text: 'Ligne 1\nLigne 2',
      truncated: false,
      markdown: false
    })
    expect(session.getResearchPreview(markdown)).toMatchObject({ type: 'text', markdown: true })

    const preview = session.getResearchPreview(docx)
    expect(preview.type).toBe('docx')
    if (preview.type !== 'docx') return
    expect(preview.paragraphs).toEqual([
      { style: 'h1', text: 'Les armes de siège' },
      { style: 'p', text: 'Un trébuchet lance 90 kg & plus.' },
      { style: 'li', text: 'Contrepoids' },
      { style: 'p', text: '' },
      { style: 'p', text: 'Fin\tde ligne' }
    ])
    expect(errorCode(() => session.getResearchPreview(importOne(session, 'd.png', PNG)))).toBe(
      'invalid-input'
    )
    session.close()
  })

  it('un long texte est tronqué', () => {
    const session = create()
    const id = importOne(session, 'long.txt', Buffer.from('é'.repeat(250_000)))
    const preview = session.getResearchPreview(id)
    expect(preview.type === 'text' && preview.truncated).toBe(true)
    expect(preview.type === 'text' && Array.from(preview.text).length).toBe(200_000)
    session.close()
  })

  it('un DOCX illisible donne un aperçu vide, pas une erreur', () => {
    const session = create()
    const broken = makeZip([{ name: 'word/document.xml', data: Buffer.from('<w:p>mal formé') }])
    const id = importOne(session, 'x.docx', broken)
    expect(session.getResearchPreview(id)).toEqual({
      type: 'docx',
      paragraphs: [],
      truncated: false
    })
    session.close()
  })
})

describe('Recherche – corbeille et suppression définitive', () => {
  it('la corbeille garde tout ; la restauration remet le document', () => {
    const session = create()
    const id = importOne(session, 'a.png', PNG)
    session.trashResearchItem(id)
    expect(session.getResearch().items[0]!.trashed).toBe(true)
    expect(files(session, 'research')).toHaveLength(1)
    const restored = session.restoreResearchItem(id)
    expect(restored.items[0]!.trashed).toBe(false)
    expect(restored.focusId).toBe(id)
    session.close()
  })

  it('refuse de supprimer définitivement un document qui n’est pas à la corbeille', () => {
    const session = create()
    const id = note(session)
    expect(errorCode(() => session.purgeResearchItem(id))).toBe('invalid-input')
    expect(session.getResearch().items).toHaveLength(1)
    session.close()
  })

  it('suppression définitive : sauvegarde d’abord, fichier mis de côté (pas détruit)', () => {
    const session = create()
    const id = importOne(session, 'a.png', PNG)
    session.trashResearchItem(id)
    const before = session.listBackups().length
    const change = session.purgeResearchItem(id)
    expect(change.items).toEqual([])
    expect(session.listBackups().length).toBe(before + 1)
    expect(files(session, 'research')).toEqual([])
    expect(files(session, 'trash')).toHaveLength(1)
    const db = openDatabase(join(session.dir, 'project.db'))
    expect((db.prepare('SELECT COUNT(*) AS n FROM asset').get() as { n: number }).n).toBe(0)
    db.close()
    session.close()
  })

  it('vider la corbeille', () => {
    const session = create()
    const a = importOne(session, 'a.png', PNG)
    const b = note(session)
    const keep = note(session, 'garder')
    session.trashResearchItem(a)
    session.trashResearchItem(b)
    const change = session.emptyResearchTrash()
    expect(change.items.map((i) => i.id)).toEqual([keep])
    expect(files(session, 'trash')).toHaveLength(1)
    session.close()
  })

  it('un fichier mis de côté revient tout seul si une sauvegarde ancienne est restaurée', () => {
    const session = create()
    const id = importOne(session, 'a.png', PNG)
    const path = (() => {
      const db = openDatabase(join(session.dir, 'project.db'))
      const row = db.prepare('SELECT path FROM asset').get() as { path: string }
      db.close()
      return row.path
    })()
    session.trashResearchItem(id)
    session.purgeResearchItem(id)
    expect(resolveAssetPath(session.dir, path)).not.toBeNull()
    expect(files(session, 'research')).toHaveLength(1)
    expect(files(session, 'trash')).toEqual([])
    session.close()
  })

  it('les fichiers mis de côté depuis plus de 30 jours sont détruits à l’ouverture', () => {
    const session = create()
    const id = importOne(session, 'a.png', PNG)
    session.trashResearchItem(id)
    session.purgeResearchItem(id)
    const dir = session.dir
    session.close()

    const trashFile = join(dir, 'assets', 'trash', readdirSync(join(dir, 'assets', 'trash'))[0]!)
    // 10 jours : conservé
    utimesSync(trashFile, new Date('2026-04-21T10:00:00Z'), new Date('2026-04-21T10:00:00Z'))
    expect(purgeExpiredAssets(dir, new Date('2026-05-01T10:00:00Z'), 30)).toBe(0)
    expect(existsSync(trashFile)).toBe(true)
    // 40 jours : détruit
    utimesSync(trashFile, new Date('2026-03-20T10:00:00Z'), new Date('2026-03-20T10:00:00Z'))
    ProjectSession.open(dir, { now }).close()
    expect(existsSync(trashFile)).toBe(false)
  })

  it('un fichier disparu du disque donne une erreur claire, pas un plantage', () => {
    const session = create()
    const id = importOne(session, 'a.png', PNG)
    for (const name of files(session, 'research')) {
      rmSync(join(session.dir, 'assets', 'research', name))
    }
    expect(errorCode(() => session.getResearchFile(id))).toBe('io-error')
    expect(errorCode(() => session.getResearchFilePath(id))).toBe('io-error')
    session.close()
  })
})

describe('Recherche – étiquettes', () => {
  it('assigne les étiquettes du projet ; la suppression d’une étiquette la retire des documents', () => {
    const session = create()
    const tag = session.createTag('Moyen Âge', '#aa5500').tags[0]!
    const id = note(session)
    expect(session.setResearchTags(id, [tag.id]).tagIds).toEqual([tag.id])
    expect(session.getResearch().items[0]!.tagIds).toEqual([tag.id])
    expect(errorCode(() => session.setResearchTags(id, [999]))).toBe('tag-not-found')
    expect(session.getResearch().items[0]!.tagIds).toEqual([tag.id])
    session.deleteTag(tag.id)
    expect(session.getResearch().items[0]!.tagIds).toEqual([])
    session.close()
  })
})

describe('Recherche – liens', () => {
  function world(session: ProjectSession): { sceneId: number; entityId: number } {
    const sceneId = session.createNode({ kind: 'scene', parentId: null, title: 'Scène' }).id
    session.saveContent(sceneId, docOf('Texte.'))
    const categoryId = session.getWorld().categories[0]!.id
    const entityId = session.createEntity({ categoryId, name: 'Aldéran', parentId: null }).value
      .focusId!
    return { sceneId, entityId }
  }

  it('relie un document à une scène et à une fiche ; un doublon est ignoré', () => {
    const session = create()
    const { sceneId, entityId } = world(session)
    const id = note(session)
    session.addResearchLink(id, 'node', sceneId)
    session.addResearchLink(id, 'node', sceneId)
    const change = session.addResearchLink(id, 'entity', entityId)
    expect(change.links).toEqual([
      { itemId: id, kind: 'node', targetId: sceneId },
      { itemId: id, kind: 'entity', targetId: entityId }
    ])
    expect(session.removeResearchLink(id, 'node', sceneId).links).toEqual([
      { itemId: id, kind: 'entity', targetId: entityId }
    ])
    session.close()
  })

  it('refuse une cible inconnue', () => {
    const session = create()
    const id = note(session)
    expect(errorCode(() => session.addResearchLink(id, 'node', 99))).toBe('node-not-found')
    expect(errorCode(() => session.addResearchLink(id, 'entity', 99))).toBe('entity-not-found')
    expect(errorCode(() => session.addResearchLink(99, 'node', 1))).toBe('research-not-found')
    session.close()
  })

  it('les liens disparaissent avec la scène ou la fiche supprimée définitivement, pas avec la corbeille', () => {
    const session = create()
    const { sceneId, entityId } = world(session)
    const id = note(session)
    session.addResearchLink(id, 'node', sceneId)
    session.addResearchLink(id, 'entity', entityId)

    session.trashNode(sceneId)
    session.trashEntity(entityId)
    expect(session.getResearch().links).toHaveLength(2)

    session.purgeNode(sceneId)
    session.purgeEntity(entityId)
    expect(session.getResearch().links).toEqual([])
    expect(session.getResearch().items).toHaveLength(1)
    session.close()
  })

  it('les liens survivent à la corbeille du document', () => {
    const session = create()
    const { sceneId } = world(session)
    const id = note(session)
    session.addResearchLink(id, 'node', sceneId)
    session.trashResearchItem(id)
    session.restoreResearchItem(id)
    expect(session.getResearch().links).toHaveLength(1)
    session.close()
  })
})

describe('Recherche – persistance', () => {
  it('tout est retrouvé à la réouverture du projet', () => {
    const session = create()
    session.createResearchFolder('Cartes')
    const folder = session.getResearch().folders[0]!.id
    const a = note(session, 'Note')
    session.updateResearchItem(a, { body: 'Contenu', folderId: folder })
    const b = importOne(session, 'carte.png', PNG, folder)
    const dir = session.dir
    session.close()

    const reopened = ProjectSession.open(dir, { now })
    const state = reopened.getResearch()
    expect(state.folders.map((f) => f.name)).toEqual(['Cartes'])
    expect(state.items.map((i) => [i.id, i.folderId])).toEqual([
      [a, folder],
      [b, folder]
    ])
    expect(reopened.getResearchDetail(a).body).toBe('Contenu')
    expect(Buffer.from(reopened.getResearchFile(b).data).equals(PNG)).toBe(true)
    reopened.close()
  })

  it('un projet de la phase 6 est migré sans perte', () => {
    const session = create()
    const sceneId = session.createNode({ kind: 'scene', parentId: null, title: 'S' }).id
    const dir = session.dir
    session.close()
    const db = openDatabase(join(dir, 'project.db'))
    for (const table of [
      // Tables de la phase 8 (migration 7), qui dépendent des précédentes.
      'replace_change',
      'replace_batch',
      'saved_search',
      'research_text',
      'research_link',
      'research_item_tag',
      'export_template',
      'writing_session',
      'research_item',
      'research_folder',
      'asset'
    ]) {
      db.exec(`DROP TABLE ${table}`)
    }
    db.exec('PRAGMA user_version = 5')
    db.close()
    const reopened = ProjectSession.open(dir, { now })
    expect(reopened.getNode(sceneId).title).toBe('S')
    expect(reopened.getResearch().items).toEqual([])
    reopened.close()
  })
})
