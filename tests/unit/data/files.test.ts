// @vitest-environment node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { writeFileAtomic } from '../../../src/main/data/atomic-file'
import { sanitizeFolderName, uniqueProjectDir } from '../../../src/main/data/project-folder'
import {
  addRecent,
  listRecents,
  MAX_RECENTS,
  readRecents,
  removeRecent
} from '../../../src/main/data/recents'
import { ProjectManager } from '../../../src/main/project-manager'
import { parseCreateNode, parseNewProjectInput } from '@shared/validation'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'

registerTmpCleanup()

describe('noms de dossier', () => {
  it('nettoie les caractères interdits sous Windows et les noms réservés', () => {
    expect(sanitizeFolderName('Qui a tué ? <Roger>: "x"/y\\z|*')).toBe('Qui a tué Roger x y z')
    expect(sanitizeFolderName('   ...  ')).toBe('Projet')
    expect(sanitizeFolderName('CON')).toBe('_CON')
    expect(sanitizeFolderName('Titre. ')).toBe('Titre')
    expect(Array.from(sanitizeFolderName('é'.repeat(200))).length).toBe(80)
  })

  it('choisit un chemin libre', () => {
    const parent = tmpDir()
    const first = uniqueProjectDir(parent, 'Mon roman')
    mkdirSync(first)
    expect(uniqueProjectDir(parent, 'Mon roman')).toBe(join(parent, 'Mon roman (2).imagina'))
  })
})

describe('écriture atomique', () => {
  it('remplace le contenu sans laisser de fichier temporaire', () => {
    const dir = tmpDir()
    const file = join(dir, 'sous', 'data.json')
    writeFileAtomic(file, 'v1')
    writeFileAtomic(file, 'v2')
    expect(readFileSync(file, 'utf8')).toBe('v2')
    expect(readdirSync(join(dir, 'sous'))).toEqual(['data.json'])
  })
})

describe('projets récents', () => {
  it('dédoublonne, ordonne et limite la liste', () => {
    const file = join(tmpDir(), 'recents.json')
    for (let i = 0; i < MAX_RECENTS + 3; i++) {
      addRecent(file, { path: `/p/${i}`, title: `P${i}`, author: '', openedAt: 'x' })
    }
    addRecent(file, { path: '/p/5', title: 'P5 bis', author: '', openedAt: 'y' })
    const list = readRecents(file)
    expect(list).toHaveLength(MAX_RECENTS)
    expect(list[0]).toMatchObject({ path: '/p/5', title: 'P5 bis' })
    expect(list.filter((r) => r.path === '/p/5')).toHaveLength(1)
    removeRecent(file, '/p/5')
    expect(readRecents(file).some((r) => r.path === '/p/5')).toBe(false)
  })

  it('tolère un fichier absent ou corrompu', () => {
    const dir = tmpDir()
    expect(readRecents(join(dir, 'nope.json'))).toEqual([])
    const bad = join(dir, 'bad.json')
    writeFileSync(bad, '{{{ pas du json')
    expect(readRecents(bad)).toEqual([])
    writeFileSync(
      bad,
      JSON.stringify([{ path: 3 }, { path: '/a', title: 't', author: '', openedAt: 'x' }])
    )
    expect(readRecents(bad)).toHaveLength(1)
  })

  it('indique si le dossier existe encore', () => {
    const file = join(tmpDir(), 'recents.json')
    addRecent(file, { path: '/introuvable', title: 'X', author: '', openedAt: 'x' })
    expect(listRecents(file)[0]?.exists).toBe(false)
  })
})

describe('ProjectManager', () => {
  it('crée, mémorise, ferme puis rouvre un projet', () => {
    const parent = tmpDir()
    const manager = new ProjectManager(join(tmpDir(), 'recents.json'))
    const created = manager.create(parent, SAMPLE_PROJECT)
    expect(created.meta.title).toBe(SAMPLE_PROJECT.title)
    expect(manager.current).not.toBeNull()
    expect(manager.listRecent()).toHaveLength(1)
    expect(manager.listRecent()[0]?.exists).toBe(true)
    expect(manager.isRecent(created.path)).toBe(true)

    manager.close()
    expect(manager.current).toBeNull()
    expect(existsSync(created.path)).toBe(true)

    const reopened = manager.open(created.path)
    expect(reopened.recovery).toEqual({ kind: 'none' })
    manager.close()
  })

  it('ferme le projet précédent quand on en ouvre un autre', () => {
    const parent = tmpDir()
    const manager = new ProjectManager(join(tmpDir(), 'recents.json'))
    const a = manager.create(parent, SAMPLE_PROJECT)
    const sessionA = manager.current
    const b = manager.create(parent, { ...SAMPLE_PROJECT, title: 'Autre' })
    expect(sessionA?.isClosed).toBe(true)
    expect(a.path).not.toBe(b.path)
    expect(manager.listRecent().map((r) => r.title)).toEqual(['Autre', SAMPLE_PROJECT.title])
    manager.close()
  })

  it('échoue proprement sans projet ouvert', () => {
    const manager = new ProjectManager(join(tmpDir(), 'recents.json'))
    expect(() => manager.requireSession()).toThrowError(AppError)
  })
})

describe('validation des entrées IPC', () => {
  it('nettoie et valide un nouveau projet', () => {
    expect(parseNewProjectInput({ ...SAMPLE_PROJECT, title: '  Titre  ' }).title).toBe('Titre')
    expect(() => parseNewProjectInput({ ...SAMPLE_PROJECT, title: '   ' })).toThrowError(AppError)
    expect(() => parseNewProjectInput({ ...SAMPLE_PROJECT, kind: 'poeme' })).toThrowError(AppError)
    expect(() => parseNewProjectInput({ ...SAMPLE_PROJECT, wordGoal: -1 })).toThrowError(AppError)
    expect(() => parseNewProjectInput({ ...SAMPLE_PROJECT, wordGoal: 1.5 })).toThrowError(AppError)
    expect(() => parseNewProjectInput(null)).toThrowError(AppError)
    expect(parseNewProjectInput({ ...SAMPLE_PROJECT, wordGoal: null }).wordGoal).toBeNull()
  })

  it('valide la création de nœud', () => {
    expect(parseCreateNode({ kind: 'scene', parentId: null, title: 'x' })).toEqual({
      kind: 'scene',
      parentId: null,
      title: 'x'
    })
    expect(() => parseCreateNode({ kind: 'dossier', parentId: null, title: '' })).toThrowError(
      AppError
    )
    expect(() => parseCreateNode({ kind: 'scene', parentId: 'a', title: '' })).toThrowError(
      AppError
    )
    expect(() => parseCreateNode({ kind: 'scene', parentId: 0, title: '' })).toThrowError(AppError)
  })
})
