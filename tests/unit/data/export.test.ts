// @vitest-environment node
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { DEFAULT_OPTIONS, EXPORT_LIMITS, optionsToTemplate } from '@shared/export'
import { openDatabase } from '../../../src/main/data/database'
import { LATEST_VERSION, getSchemaVersion } from '../../../src/main/data/migrations'
import { ProjectSession } from '../../../src/main/data/project-session'
import { listZipEntries, readZipEntry } from '../../../src/main/data/zip-reader'
import { ZipWriter, writeZipAtomic } from '../../../src/main/export/zip-writer'
import { makeFixture } from '../export/helpers'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : `autre: ${String(error)}`
  }
  return undefined
}

/** PNG minimal valide pour la couverture (signature + IHDR 2×3). */
function png(): Buffer {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(2, 16)
  b.writeUInt32BE(3, 20)
  return b
}

describe('écrivain ZIP', () => {
  it('relit exactement ce qui a été écrit (noms accentués, vide, gros contenu compressible)', () => {
    const dir = tmpDir()
    const path = join(dir, 'a.zip')
    const big = Buffer.from('abcde '.repeat(50_000))
    writeZipAtomic(path, (zip) => {
      zip.addFile('mimetype', 'application/epub+zip', { store: true })
      zip.addFile('dossier/é à ü.txt', 'Élément — «test»')
      zip.addFile('vide.txt', '')
      zip.addFile('gros.bin', big)
    })
    const data = readFileSync(path)
    const entries = listZipEntries(data)
    expect(entries.map((e) => e.name)).toEqual([
      'mimetype',
      'dossier/é à ü.txt',
      'vide.txt',
      'gros.bin'
    ])
    expect(entries[0]).toMatchObject({ method: 0 })
    expect(entries[3]!.method).toBe(8)
    expect(entries[3]!.compressedSize).toBeLessThan(big.length / 10)
    const read = (i: number): Buffer => readZipEntry(data, entries[i]!, 10_000_000)!
    expect(read(0).toString()).toBe('application/epub+zip')
    expect(read(1).toString()).toBe('Élément — «test»')
    expect(read(2).length).toBe(0)
    expect(read(3).equals(big)).toBe(true)
  })

  it('l’archive est lisible par un outil externe (unzip -t) quand il est présent', async () => {
    const { execFileSync } = await import('node:child_process')
    const dir = tmpDir()
    const path = join(dir, 'b.zip')
    writeZipAtomic(path, (zip) => zip.addFile('x/y.txt', 'bonjour'))
    try {
      const out = execFileSync('unzip', ['-t', path], { encoding: 'utf8' })
      expect(out).toContain('No errors detected')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  })

  it('un échec en cours d’écriture ne laisse rien et ne touche pas un fichier existant', () => {
    const dir = tmpDir()
    const path = join(dir, 'c.zip')
    writeFileSync(path, 'ancien')
    expect(() =>
      writeZipAtomic(path, (zip) => {
        zip.addFile('a.txt', 'a')
        throw new Error('panne')
      })
    ).toThrow(AppError)
    expect(readFileSync(path, 'utf8')).toBe('ancien')
    expect(readdirSync(dir)).toEqual(['c.zip'])
  })

  it('refuse d’écrire dans une archive terminée', () => {
    const zip = new ZipWriter(join(tmpDir(), 'd.zip'))
    zip.finish()
    expect(() => zip.addFile('x', 'y')).toThrow()
  })
})

describe('modèles d’export enregistrés', () => {
  it('migration v9 : table présente, version à jour', () => {
    const f = makeFixture()
    const path = f.session.dir
    f.session.close()
    const db = openDatabase(join(path, 'project.db'))
    expect(getSchemaVersion(db)).toBe(LATEST_VERSION)
    expect(LATEST_VERSION).toBeGreaterThanOrEqual(9)
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE name = 'export_template'").get()
    ).toBeTruthy()
    db.close()
  })

  it('crée, remplace (même nom, sans tenir compte de la casse), liste dans l’ordre, supprime', () => {
    const s = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    const base = optionsToTemplate(DEFAULT_OPTIONS)
    s.saveExportTemplate('Éditeur', base)
    let list = s.saveExportTemplate('Relecture bêta', { ...base, format: 'epub' })
    expect(list.map((t) => t.name)).toEqual(['Éditeur', 'Relecture bêta'])
    expect(list.every((t) => !t.builtin && /^user:\d+$/u.test(t.id))).toBe(true)
    // Même nom à la casse près (ASCII) : remplacé, pas dupliqué.
    list = s.saveExportTemplate('RELECTURE bêta', { ...base, format: 'docx' })
    expect(list).toHaveLength(2)
    expect(list[1]!.options.format).toBe('docx')
    list = s.deleteExportTemplate(Number(list[0]!.id.slice(5)))
    expect(list.map((t) => t.name)).toEqual(['Relecture bêta'])
    expect(code(() => s.deleteExportTemplate(9999))).toBe('template-not-found')
    s.close()
  })

  it('survit à la réouverture ; des options abîmées en base redeviennent valides', () => {
    const s = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    s.saveExportTemplate('Mien', { ...optionsToTemplate(DEFAULT_OPTIONS), format: 'html' })
    const path = s.dir
    s.close()
    const db = openDatabase(join(path, 'project.db'))
    db.prepare("UPDATE export_template SET options = '{pas du json'").run()
    db.close()
    const reopened = ProjectSession.open(path)
    const [tpl] = reopened.listExportTemplates()
    expect(tpl!.name).toBe('Mien')
    expect(tpl!.options).toEqual(optionsToTemplate(DEFAULT_OPTIONS))
    reopened.close()
  })

  it('limite le nombre de modèles', () => {
    const s = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    const base = optionsToTemplate(DEFAULT_OPTIONS)
    for (let i = 0; i < EXPORT_LIMITS.maxTemplates; i++) s.saveExportTemplate(`M${i}`, base)
    expect(code(() => s.saveExportTemplate('de trop', base))).toBe('limit-reached')
    s.close()
  })
})

describe('couverture', () => {
  it('copie une image PNG dans le projet, la relit, la remplace, la retire', () => {
    const f = makeFixture()
    const src = join(tmpDir(), 'c.png')
    writeFileSync(src, png())
    expect(f.session.getExportCover()).toBeNull()
    const cover = f.session.setExportCover(src)
    expect(cover).toMatchObject({ ext: 'png', width: 2, height: 3 })
    expect(existsSync(join(f.session.dir, 'assets', 'export', 'cover.png'))).toBe(true)
    expect(f.session.getExportCover()?.mime).toBe('image/png')
    f.session.clearExportCover()
    expect(f.session.getExportCover()).toBeNull()
    f.session.close()
  })

  it('refuse un fichier qui n’est pas une image PNG / JPEG (même renommé), ou trop gros', () => {
    const f = makeFixture()
    const dir = tmpDir()
    writeFileSync(join(dir, 'faux.png'), '<svg onload="alert(1)"/>')
    writeFileSync(join(dir, 'gif.png'), Buffer.from('GIF89a......'))
    writeFileSync(join(dir, 'vide.png'), '')
    expect(code(() => f.session.setExportCover(join(dir, 'faux.png')))).toBe('invalid-input')
    expect(code(() => f.session.setExportCover(join(dir, 'gif.png')))).toBe('invalid-input')
    expect(code(() => f.session.setExportCover(join(dir, 'vide.png')))).toBe('invalid-input')
    expect(code(() => f.session.setExportCover(join(dir, 'absent.png')))).toBe('io-error')
    expect(existsSync(join(f.session.dir, 'assets', 'export'))).toBe(false)
    f.session.close()
  })
})

describe('archive complète du projet', () => {
  it('contient un project.db cohérent, tous les fichiers de assets/, sans sauvegardes ni liens ni temporaires', () => {
    const f = makeFixture()
    const assets = join(f.session.dir, 'assets')
    mkdirSync(join(assets, 'world'), { recursive: true })
    writeFileSync(join(assets, 'world', '1-1.png'), png())
    writeFileSync(join(assets, 'world', 'reste.png.tmp'), 'temp')
    f.session.createBackup('manual')
    const target = join(tmpDir(), 'archive.zip')
    const result = f.session.createArchive(target)
    expect(result.files).toBeGreaterThanOrEqual(3)

    const data = readFileSync(target)
    const names = listZipEntries(data).map((e) => e.name)
    expect(names).toContain('LISEZMOI.txt')
    expect(names).toContain('Les Brumes d’Aval.imagina/project.db')
    expect(names).toContain('Les Brumes d’Aval.imagina/assets/world/1-1.png')
    expect(names.some((n) => n.includes('/backups/'))).toBe(false)
    expect(names.some((n) => n.endsWith('.tmp'))).toBe(false)

    // La base archivée s'ouvre et contient le texte.
    const entry = listZipEntries(data).find((e) => e.name.endsWith('project.db'))!
    const restored = join(tmpDir(), 'restaure.imagina')
    mkdirSync(restored)
    writeFileSync(join(restored, 'project.db'), readZipEntry(data, entry, 500_000_000)!)
    const reopened = ProjectSession.open(restored)
    expect(reopened.getNode(f.ids.s2).title).toBe('Nuit')
    expect(reopened.getMeta().title).toBe('Les Brumes d’Aval')
    reopened.close()
    // Le projet d'origine n'a pas bougé et reste utilisable.
    expect(f.session.getNode(f.ids.s2).title).toBe('Nuit')
    expect(readdirSync(join(target, '..'))).toEqual(['archive.zip'])
    f.session.close()
  })
})
