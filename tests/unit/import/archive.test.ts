import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import { restoreArchive, planRestore } from '../../../src/main/data/archive-restore'
import { ZipFile } from '../../../src/main/data/zip-file'
import { ProjectSession } from '../../../src/main/data/project-session'
import { writeZipAtomic } from '../../../src/main/export/zip-writer'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from '../data/helpers'

registerTmpCleanup()

function makeArchive(): { zip: string; title: string } {
  const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
  const scene = session.createNode({ kind: 'scene', parentId: null, title: 'Scène' })
  session.saveContent(scene.id, docOf('Texte du projet archivé.'))
  mkdirAsset(session.dir)
  const zip = join(tmpDir(), 'archive.zip')
  session.createArchive(zip)
  session.close()
  return { zip, title: SAMPLE_PROJECT.title }
}

function mkdirAsset(dir: string): void {
  const assets = join(dir, 'assets', 'world')
  writeZipFree(assets)
  writeFileSync(join(assets, 'img.png'), Buffer.from([1, 2, 3, 4]))
}

function writeZipFree(path: string): void {
  // mkdir -p sans importer fs deux fois
  mkdirSync(path, { recursive: true })
}

/** ZIP fabriqué à la main, avec des noms et des attributs arbitraires (que le writer refuse d'écrire). */
function rawZip(
  entries: { name: string; data?: string; attrs?: number; flags?: number }[]
): string {
  const path = join(tmpDir(), 'raw.zip')
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name)
    const data = Buffer.from(e.data ?? '')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(e.flags ?? 0, 6)
    local.writeUInt32LE(crc32(data), 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x031e, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(e.flags ?? 0, 8)
    central.writeUInt32LE(crc32(data), 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(((e.attrs ?? 0o100644) << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    locals.push(local, name, data)
    centrals.push(central, name)
    offset += 30 + name.length + data.length
  }
  const central = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  writeFileSync(path, Buffer.concat([...locals, central, end]))
  return path
}

describe('restauration d’une archive de projet', () => {
  it('restaure l’archive de l’Export dans un nouveau dossier, et le projet s’ouvre', () => {
    const { zip } = makeArchive()
    const parent = tmpDir()
    const dir = restoreArchive(zip, parent)
    expect(dir).toBe(join(parent, 'Les Brumes d’Aval.imagina'))
    expect(readFileSync(join(dir, 'assets', 'world', 'img.png'))).toEqual(Buffer.from([1, 2, 3, 4]))
    const session = ProjectSession.open(dir)
    expect(session.listNodes().map((n) => n.title)).toEqual(['Scène'])
    expect(session.getMeta().title).toBe(SAMPLE_PROJECT.title)
    session.close()
    expect(readdirSync(parent)).toEqual(['Les Brumes d’Aval.imagina']) // aucun résidu
  })

  it('n’écrase jamais un projet existant', () => {
    const { zip } = makeArchive()
    const parent = tmpDir()
    const first = restoreArchive(zip, parent)
    const second = restoreArchive(zip, parent)
    expect(second).not.toBe(first)
    expect(second.endsWith('(2).imagina')).toBe(true)
    expect(existsSync(join(first, 'project.db'))).toBe(true)
  })

  it('refuse les chemins dangereux sans rien laisser sur le disque', () => {
    const bad = [
      '../evil.txt',
      'Projet.imagina/../../evil.txt',
      '/etc/passwd',
      'C:/evil.txt',
      'Projet.imagina\\assets\\x',
      'Projet.imagina/assets/./x',
      'Projet.imagina/assets/a:b',
      'Projet.imagina/assets/x.'
    ]
    for (const name of bad) {
      const zip = rawZip([{ name: 'Projet.imagina/project.db', data: 'x' }, { name }])
      const parent = tmpDir()
      expect(() => restoreArchive(zip, parent), name).toThrowError(/archive-unsafe/)
      expect(readdirSync(parent)).toEqual([])
    }
  })

  it('refuse liens symboliques, entrées chiffrées et noms en double', () => {
    const parent = tmpDir()
    expect(() =>
      restoreArchive(
        rawZip([
          { name: 'P.imagina/project.db', data: 'x' },
          { name: 'P.imagina/assets/l', attrs: 0o120777 }
        ]),
        parent
      )
    ).toThrowError(/archive-unsafe/)
    expect(() =>
      restoreArchive(rawZip([{ name: 'P.imagina/project.db', data: 'x', flags: 1 }]), parent)
    ).toThrowError(/archive-unsafe/)
    expect(() =>
      restoreArchive(
        rawZip([
          { name: 'P.imagina/project.db', data: 'x' },
          { name: 'p.imagina/PROJECT.DB', data: 'y' }
        ]),
        parent
      )
    ).toThrowError(/archive-unsafe/)
    expect(readdirSync(parent)).toEqual([])
  })

  it('refuse ce qui n’est pas une archive de projet', () => {
    const parent = tmpDir()
    const notZip = join(tmpDir(), 'x.zip')
    writeFileSync(notZip, 'pas un zip du tout, vraiment pas un zip du tout')
    expect(() => restoreArchive(notZip, parent)).toThrowError(/archive-invalid/)
    expect(() =>
      restoreArchive(rawZip([{ name: 'P.imagina/notes.txt', data: 'x' }]), parent)
    ).toThrowError(/archive-invalid/)
    expect(() =>
      restoreArchive(
        rawZip([
          { name: 'a/project.db', data: 'x' },
          { name: 'b/assets/x', data: 'y' }
        ]),
        parent
      )
    ).toThrowError(/archive-invalid/)
    // Base inutilisable : refusée, rien ne reste.
    expect(() =>
      restoreArchive(
        rawZip([{ name: 'P.imagina/project.db', data: 'ceci n’est pas SQLite' }]),
        parent
      )
    ).toThrowError(/archive-invalid/)
    expect(readdirSync(parent)).toEqual([])
  })

  it('détecte une entrée corrompue (somme de contrôle) ou qui ment sur sa taille', () => {
    const { zip } = makeArchive()
    const data = readFileSync(zip)
    const open = (bytes: Buffer): ZipFile => {
      const p = join(tmpDir(), 'c.zip')
      writeFileSync(p, bytes)
      return ZipFile.open(p)
    }
    const good = open(data)
    const entry = good.entries.find((e) => e.name.endsWith('LISEZMOI.txt'))!
    expect(good.read(entry, 1e6).toString()).toContain('Archive d')
    good.close()
    const broken = Buffer.from(data)
    const at = entry.localOffset + 30 + Buffer.byteLength(entry.name) + 5
    broken[at] = (broken[at] ?? 0) ^ 0xff
    const z = open(broken)
    expect(() => z.read(entry, 1e6)).toThrowError(/archive-invalid/)
    expect(() => z.read({ ...entry, uncompressedSize: 5e9 }, 1e6)).toThrowError(/archive-too-large/)
    z.close()
  })

  it('plafonne la taille annoncée', () => {
    const zip = rawZip([{ name: 'P.imagina/project.db', data: 'x' }])
    const z = ZipFile.open(zip)
    const huge = z.entries.map((e) => ({ ...e, uncompressedSize: 2 * 1024 ** 3 }))
    expect(() => planRestore(huge)).toThrowError(/archive-too-large/)
    z.close()
  })

  it('ignore les sauvegardes et fichiers de journal de la base, extrait le reste', () => {
    const { zip } = makeArchive()
    const z = ZipFile.open(zip)
    const plan = planRestore([
      ...z.entries,
      { ...z.entries[0]!, name: 'Les Brumes d’Aval.imagina/backups/x.db' },
      { ...z.entries[0]!, name: 'Les Brumes d’Aval.imagina/project.db-wal' }
    ])
    expect(plan.files.map((f) => f.relative).sort()).toEqual(['assets/world/img.png', 'project.db'])
    z.close()
  })

  it('un ZIP écrit par l’application se relit en entier', () => {
    const path = join(tmpDir(), 'w.zip')
    writeZipAtomic(path, (zip) => {
      zip.addFile('a.txt', 'a'.repeat(5000))
      zip.addFile('b/c.bin', Buffer.from([0, 1, 2]), { store: true })
    })
    const z = ZipFile.open(path)
    expect(z.entries.map((e) => e.name)).toEqual(['a.txt', 'b/c.bin'])
    expect(z.read(z.entries[0]!, 1e6).length).toBe(5000)
    z.close()
  })
})
