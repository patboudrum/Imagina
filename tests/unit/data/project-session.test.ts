// @vitest-environment node
import { existsSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { openDatabase } from '../../../src/main/data/database'
import { getSchemaVersion, LATEST_VERSION } from '../../../src/main/data/migrations'
import { localDay, ProjectSession } from '../../../src/main/data/project-session'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

/** Horloge contrôlable. */
function clock(start = '2026-03-10T14:00:00'): { now: () => Date; set: (iso: string) => void } {
  let current = new Date(start)
  return { now: () => new Date(current), set: (iso) => void (current = new Date(iso)) }
}

function errorCode(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : `autre: ${String(error)}`
  }
  return undefined
}

function setup(): { parent: string; session: ProjectSession; c: ReturnType<typeof clock> } {
  const parent = tmpDir()
  const c = clock()
  const session = ProjectSession.create(parent, SAMPLE_PROJECT, { now: c.now })
  return { parent, session, c }
}

describe('création de projet', () => {
  it('crée le dossier .imagina avec base, assets et sauvegardes', () => {
    const { session } = setup()
    expect(session.dir.endsWith('.imagina')).toBe(true)
    expect(existsSync(join(session.dir, 'project.db'))).toBe(true)
    expect(existsSync(join(session.dir, 'assets'))).toBe(true)
    expect(existsSync(join(session.dir, 'backups'))).toBe(true)
    const meta = session.getMeta()
    expect(meta).toMatchObject({
      title: SAMPLE_PROJECT.title,
      author: 'A. Test',
      kind: 'novel',
      wordGoal: 80000,
      language: 'fr'
    })
    expect(session.getStatuses()).toHaveLength(6)
    session.close()
  })

  it('ne remplace jamais un projet existant du même titre', () => {
    const { parent, session } = setup()
    const second = ProjectSession.create(parent, SAMPLE_PROJECT)
    expect(second.dir).not.toBe(session.dir)
    expect(second.dir).toContain('(2)')
    session.close()
    second.close()
  })
})

describe('plan (nœuds)', () => {
  it('crée parties, chapitres et scènes avec des positions croissantes', () => {
    const { session } = setup()
    const part = session.createNode({ kind: 'part', parentId: null, title: 'Partie I' })
    const ch1 = session.createNode({ kind: 'chapter', parentId: part.id, title: 'Chapitre 1' })
    const ch2 = session.createNode({ kind: 'chapter', parentId: part.id, title: 'Chapitre 2' })
    const sc = session.createNode({ kind: 'scene', parentId: ch1.id, title: 'Arrivée' })
    expect([ch1.position, ch2.position, sc.position]).toEqual([0, 1, 0])
    expect(session.listNodes().map((n) => n.title)).toEqual([
      'Partie I',
      'Chapitre 1',
      'Chapitre 2',
      'Arrivée'
    ])
    session.close()
  })

  it('refuse une hiérarchie invalide ou un parent inexistant', () => {
    const { session } = setup()
    const scene = session.createNode({ kind: 'scene', parentId: null, title: 's' })
    expect(
      errorCode(() => session.createNode({ kind: 'chapter', parentId: scene.id, title: '' }))
    ).toBe('invalid-hierarchy')
    expect(errorCode(() => session.createNode({ kind: 'scene', parentId: 999, title: '' }))).toBe(
      'node-not-found'
    )
    expect(session.listNodes()).toHaveLength(1)
    session.close()
  })

  it('renomme un nœud', () => {
    const { session } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'Ancien' })
    expect(session.renameNode(n.id, '  Nouveau  ').title).toBe('Nouveau')
    expect(errorCode(() => session.renameNode(999, 'x'))).toBe('node-not-found')
    session.close()
  })
})

describe('enregistrement du contenu', () => {
  it('met à jour document, compteurs et total du projet', () => {
    const { session } = setup()
    const a = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    const b = session.createNode({ kind: 'scene', parentId: null, title: 'B' })
    const ra = session.saveContent(a.id, docOf('Il pleuvait sur la ville.', '— Entrez, dit-elle.'))
    expect(ra.wordCount).toBe(7) // le tiret de dialogue ne compte pas
    const rb = session.saveContent(b.id, docOf('Deux mots'))
    expect(rb.projectWordCount).toBe(9)
    const detail = session.getNode(a.id)
    expect(detail.wordCount).toBe(7)
    expect(detail.contentJson).toContain('Il pleuvait')
    session.close()
  })

  it('journalise le delta quotidien, y compris les suppressions', () => {
    const { session, c } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('un deux trois quatre cinq'))
    session.saveContent(n.id, docOf('un deux trois')) // -2 mots
    session.saveContent(n.id, docOf('un deux trois quatre')) // +1 mot
    const day = localDay(c.now())
    expect(session.getWritingLog(day)).toMatchObject({ wordsAdded: 6, wordsRemoved: 2 })
    c.set('2026-03-11T09:00:00')
    session.saveContent(n.id, docOf('un deux trois quatre cinq six'))
    expect(session.getWritingLog('2026-03-11')).toMatchObject({ wordsAdded: 2, wordsRemoved: 0 })
    expect(session.getWritingLog(day)).toMatchObject({ wordsAdded: 6, wordsRemoved: 2 })
    session.close()
  })

  it("n'écrit rien (ni journal) si le contenu est identique", () => {
    const { session, c } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('un deux'))
    session.saveContent(n.id, docOf('un deux'))
    expect(session.getWritingLog(localDay(c.now()))).toMatchObject({ wordsAdded: 2 })
    session.close()
  })

  it('rejette un contenu invalide sans rien modifier', () => {
    const { session } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('bon texte'))
    expect(errorCode(() => session.saveContent(n.id, 'pas du json'))).toBe('invalid-input')
    expect(errorCode(() => session.saveContent(n.id, '{"type":"autre"}'))).toBe('invalid-input')
    expect(errorCode(() => session.saveContent(999, docOf('x')))).toBe('node-not-found')
    expect(session.getNode(n.id).wordCount).toBe(2)
    session.close()
  })

  it('alimente la recherche plein texte (accents et casse ignorés)', () => {
    const { session } = setup()
    const a = session.createNode({ kind: 'scene', parentId: null, title: 'Forêt' })
    const b = session.createNode({ kind: 'scene', parentId: null, title: 'Port' })
    session.saveContent(a.id, docOf('Le cerf traversa la clairière.'))
    session.saveContent(b.id, docOf('Les bateaux rentraient.'))
    expect(session.searchNodeIds('CLAIRIERE')).toEqual([a.id])
    expect(session.searchNodeIds('foret')).toEqual([a.id])
    expect(session.searchNodeIds('bat')).toEqual([b.id]) // préfixe
    expect(session.searchNodeIds('   ')).toEqual([])
    expect(session.searchNodeIds('"; DROP TABLE node;--')).toEqual([])
    session.close()
  })
})

describe('persistance et récupération', () => {
  it('retrouve tout après fermeture propre, sans récupération', () => {
    const { session } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('Texte durable'))
    const dir = session.dir
    session.close()

    const reopened = ProjectSession.open(dir)
    expect(reopened.recovery).toEqual({ kind: 'none' })
    expect(reopened.getNode(n.id).wordCount).toBe(2)
    expect(reopened.getProjectWordCount()).toBe(2)
    reopened.close()
  })

  it('détecte une fermeture brutale sans perdre les données validées', () => {
    const { session } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('Texte écrit juste avant le plantage'))
    // Pas de close() : le « processus » s'arrête brutalement.
    const reopened = ProjectSession.open(session.dir)
    expect(reopened.recovery).toEqual({ kind: 'unclean-shutdown' })
    expect(reopened.getNode(n.id).wordCount).toBe(6)
    reopened.close()
    session.close()
    // Après une fermeture propre, plus d'alerte.
    const again = ProjectSession.open(session.dir)
    expect(again.recovery).toEqual({ kind: 'none' })
    again.close()
  })

  it('restaure la dernière sauvegarde saine quand la base est détruite (original conservé)', () => {
    const { session, c } = setup()
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('Un texte précieux à sauver'))
    session.createBackup('manual')
    const dir = session.dir
    session.close()

    const dbPath = join(dir, 'project.db')
    rmSync(`${dbPath}-wal`, { force: true })
    rmSync(`${dbPath}-shm`, { force: true })
    writeFileSync(dbPath, Buffer.alloc(4096, 0x41)) // base détruite
    c.set('2026-03-10T15:00:00')

    const restored = ProjectSession.open(dir, { now: c.now })
    expect(restored.recovery.kind).toBe('restored-from-backup')
    expect(restored.getNode(n.id).wordCount).toBe(5)
    expect(readdirSync(dir).some((f) => f.startsWith('project.db.corrupt-'))).toBe(true)
    restored.close()
  })

  it("signale un projet corrompu sans sauvegarde plutôt que d'écraser quoi que ce soit", () => {
    const { session } = setup()
    const dir = session.dir
    session.close()
    const dbPath = join(dir, 'project.db')
    rmSync(`${dbPath}-wal`, { force: true })
    rmSync(`${dbPath}-shm`, { force: true })
    for (const f of readdirSync(join(dir, 'backups'))) rmSync(join(dir, 'backups', f))
    writeFileSync(dbPath, Buffer.alloc(4096, 0x41))
    expect(errorCode(() => ProjectSession.open(dir))).toBe('project-corrupt')
  })

  it('refuse un dossier qui n’est pas un projet', () => {
    const empty = tmpDir()
    expect(errorCode(() => ProjectSession.open(empty))).toBe('not-a-project')

    const foreign = tmpDir()
    const db = openDatabase(join(foreign, 'project.db'))
    db.exec('CREATE TABLE autre (x INTEGER)')
    db.close()
    expect(errorCode(() => ProjectSession.open(foreign))).toBe('not-a-project')
  })

  it('refuse un projet créé par une version plus récente', () => {
    const { session } = setup()
    const dir = session.dir
    session.close()
    const db = openDatabase(join(dir, 'project.db'))
    db.exec(`PRAGMA user_version = ${LATEST_VERSION + 5}`)
    db.close()
    expect(errorCode(() => ProjectSession.open(dir))).toBe('project-too-new')
    // le fichier reste intact et ré-ouvrable par une version compatible
    const check = openDatabase(join(dir, 'project.db'))
    expect(getSchemaVersion(check)).toBe(LATEST_VERSION + 5)
    check.close()
  })
})

describe('sauvegardes', () => {
  it('sauvegarde à la fermeture si le projet a changé, mais pas sinon', () => {
    const { session, c } = setup()
    const dir = session.dir
    const n = session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    session.saveContent(n.id, docOf('contenu'))
    session.close()
    expect(readdirSync(join(dir, 'backups'))).toHaveLength(1)

    c.set('2026-03-10T18:00:00')
    const reopened = ProjectSession.open(dir, { now: c.now }) // >1 h : sauvegarde « open »
    const afterOpen = readdirSync(join(dir, 'backups')).length
    expect(afterOpen).toBe(2)
    reopened.close() // rien n'a changé : pas de nouvelle sauvegarde
    expect(readdirSync(join(dir, 'backups'))).toHaveLength(afterOpen)
  })

  it('la sauvegarde périodique ne s’exécute que si quelque chose a changé', () => {
    const { session } = setup()
    expect(session.autoBackupTick()).toBeNull()
    session.createNode({ kind: 'scene', parentId: null, title: 'A' })
    expect(session.autoBackupTick()).not.toBeNull()
    expect(session.autoBackupTick()).toBeNull()
    session.close()
  })

  it('refuse toute opération après la fermeture', () => {
    const { session } = setup()
    session.close()
    expect(errorCode(() => session.listNodes())).toBe('no-project')
    expect(() => session.close()).not.toThrow()
  })
})
