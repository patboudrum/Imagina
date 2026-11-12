import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DETECTED_CHAPTER_LEVEL,
  effectiveExclusion,
  type ImportOptions
} from '../../../src/shared/import'
import { ProjectSession } from '../../../src/main/data/project-session'
import {
  PendingImport,
  applyImport,
  buildPreview,
  initialOptions,
  loadImportFile
} from '../../../src/main/import/import-service'
import { parseMarkdown } from '../../../src/main/import/markdown-import'
import { buildPlan, defaultOptions, flattenPlan } from '../../../src/main/import/plan'
import { parseText } from '../../../src/main/import/text-import'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir, docOf } from '../data/helpers'
import { makeDocx } from './helpers'

registerTmpCleanup()

const OPTS: ImportOptions = {
  chapterLevel: 1,
  splitOnBreaks: true,
  splitOnSubheadings: false,
  detectTitles: false,
  typography: false
}

const outline = (md: string, options: Partial<ImportOptions> = {}): string[] =>
  flattenPlan(buildPlan(parseMarkdown(md).blocks, { ...OPTS, ...options }, 'mon roman')).map(
    (f) => `${'-'.repeat(f.preview.depth)}${f.node.kind[0]}:${f.node.title}`
  )

describe('plan : parties, chapitres, scènes', () => {
  it('chapitres aux titres 1, scènes aux séparateurs', () => {
    expect(outline('# A\n\nun\n\n* * *\n\ndeux\n\n# B\n\ntrois')).toEqual([
      'c:A',
      '-s:Scène 1',
      '-s:Scène 2',
      'c:B',
      '-s:Scène 1'
    ])
  })

  it('titres de niveau supérieur = parties', () => {
    expect(
      outline('# Livre\n\n## A\n\nun\n\n## B\n\ndeux\n\n# Livre 2\n\n## C\n\ntrois', {
        chapterLevel: 2
      })
    ).toEqual([
      'p:Livre',
      '-c:A',
      '--s:Scène 1',
      '-c:B',
      '--s:Scène 1',
      'p:Livre 2',
      '-c:C',
      '--s:Scène 1'
    ])
  })

  it('séparateurs conservés dans le texte si on ne coupe pas', () => {
    const plan = buildPlan(
      parseMarkdown('# A\n\nun\n\n***\n\ndeux').blocks,
      { ...OPTS, splitOnBreaks: false },
      'f'
    )
    const scene = plan.roots[0]?.children[0]
    expect(plan.roots[0]?.children).toHaveLength(1)
    expect(scene?.blocks?.map((b) => b.t)).toEqual(['p', 'break', 'p'])
  })

  it('intertitres sous les chapitres = scènes titrées (si demandé)', () => {
    const md = '# A\n\nintro\n\n## Nuit\n\nx\n\n## Jour\n\ny'
    expect(outline(md, { splitOnSubheadings: true })).toEqual([
      'c:A',
      '-s:Scène 1',
      '-s:Nuit',
      '-s:Jour'
    ])
    expect(outline(md)).toEqual(['c:A', '-s:Scène 1'])
  })

  it('texte avant le premier chapitre : chapitre d’ouverture ; titre du document ignoré', () => {
    const doc = makeDocxBlocks()
    const names = flattenPlan(buildPlan(doc, OPTS, 'f')).map((f) => f.node.title)
    expect(names).toEqual(['Début du document', 'Scène 1', 'A', 'Scène 1'])
  })

  it('sans niveau de chapitre : un seul chapitre au nom du fichier', () => {
    expect(outline('un\n\n***\n\ndeux', { chapterLevel: null })).toEqual([
      'c:mon roman',
      '-s:Scène 1',
      '-s:Scène 2'
    ])
  })

  it('une scène vide ou réduite à un séparateur disparaît', () => {
    expect(outline('# A\n\n***\n\n***\n\nun\n\n***\n\n# B')).toEqual(['c:A', '-s:Scène 1', 'c:B'])
  })

  it('titres repérés à la main : « Partie », « Chapitre », « Prologue »', () => {
    const doc = parseText(
      'Partie I\nPrologue\nIl pleuvait.\nChapitre 1\nSuite.\nPartie II\nChapitre 2\nFin.'
    )
    const options: ImportOptions = {
      ...OPTS,
      chapterLevel: DETECTED_CHAPTER_LEVEL,
      detectTitles: true
    }
    expect(
      flattenPlan(buildPlan(doc.blocks, options, 'f')).map(
        (f) => `${f.node.kind[0]}:${f.node.title}`
      )
    ).toEqual([
      'p:Partie I',
      'c:Prologue',
      's:Scène 1',
      'c:Chapitre 1',
      's:Scène 1',
      'p:Partie II',
      'c:Chapitre 2',
      's:Scène 1'
    ])
  })

  it('réglages proposés d’office', () => {
    expect(defaultOptions(parseMarkdown('# A\n\nx\n\n# B\n\ny').blocks)).toMatchObject({
      chapterLevel: 1,
      splitOnBreaks: false,
      detectTitles: false
    })
    expect(defaultOptions(parseText('Chapitre 1\nx\n***\nChapitre 2\ny').blocks)).toMatchObject({
      chapterLevel: DETECTED_CHAPTER_LEVEL,
      detectTitles: true,
      splitOnBreaks: true
    })
    expect(defaultOptions(parseText('juste du texte').blocks).chapterLevel).toBeNull()
  })

  it('refuse un import qui créerait trop d’éléments', () => {
    const md = Array.from({ length: 3100 }, (_, i) => `# C${i}\n\nx`).join('\n\n')
    expect(() => buildPlan(parseMarkdown(md).blocks, OPTS, 'f')).toThrowError(/import-too-large/)
  })

  it('typographie française sur demande', () => {
    const plan = buildPlan(
      parseMarkdown('# A\n\nIl dit "oui" ! Bon...').blocks,
      { ...OPTS, typography: true },
      'f'
    )
    const text = JSON.stringify(plan.roots[0]?.children[0]?.blocks)
    expect(text).toContain('«')
    expect(text).toContain('…')
  })
})

function makeDocxBlocks(): ReturnType<typeof parseMarkdown>['blocks'] {
  return parseMarkdown('# Mon livre (titre)\n\nPréface\n\n# A\n\ntexte').blocks.map((b, i) =>
    i === 0 && b.t === 'heading' ? { ...b, level: 0 } : b
  )
}

describe('exclusion', () => {
  it('écarter un chapitre emporte ses scènes', () => {
    const plan = buildPlan(parseMarkdown('# A\n\nx\n\n***\n\ny\n\n# B\n\nz').blocks, OPTS, 'f')
    const nodes = flattenPlan(plan).map((f) => f.preview)
    expect([...effectiveExclusion(nodes, new Set([0]))]).toEqual([0, 1, 2])
  })
})

describe('import dans un projet', () => {
  function setup(): { session: ProjectSession; file: string } {
    const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    const file = join(tmpDir(), 'roman.md')
    writeFileSync(
      file,
      '# Un\n\nPremier **texte** ici.\n\n* * *\n\nSecond.\n\n# Deux\n\nTroisième.'
    )
    return { session, file }
  }

  it('ajoute à la fin sans toucher à l’existant, texte et mots exacts, sans journal d’écriture', () => {
    const { session, file } = setup()
    const existing = session.createNode({ kind: 'chapter', parentId: null, title: 'Déjà là' })
    const scene = session.createNode({ kind: 'scene', parentId: existing.id, title: 'Ancienne' })
    session.saveContent(scene.id, docOf('Texte ancien.'))
    const wordsBefore = session.getProjectWordCount()
    const logBefore = session.getStatsOverview().days

    const loaded = loadImportFile(file)
    const preview = buildPreview(loaded, initialOptions(loaded))
    expect(preview.totals).toEqual({ parts: 0, chapters: 2, scenes: 3, words: 5 })
    const { change, result } = applyImport(session, loaded, {
      token: loaded.token,
      options: preview.options,
      excluded: [],
      parentId: null
    })
    expect(result).toEqual({ parts: 0, chapters: 2, scenes: 3, words: 5 })
    const active = change.nodes.filter((n) => !n.trashed)
    const children = (parent: number | null): string[] =>
      active
        .filter((n) => n.parentId === parent)
        .sort((a, b) => a.position - b.position)
        .map((n) => n.title)
    const idOf = (title: string): number => active.find((n) => n.title === title)!.id
    expect(children(null)).toEqual(['Déjà là', 'Un', 'Deux'])
    expect(children(idOf('Un'))).toEqual(['Scène 1', 'Scène 2'])
    expect(children(idOf('Deux'))).toEqual(['Scène 1'])
    expect(children(idOf('Déjà là'))).toEqual(['Ancienne'])
    expect(change.projectWordCount).toBe(wordsBefore + 5)
    expect(session.getNode(scene.id).contentJson).toBe(docOf('Texte ancien.'))
    expect(session.getStatsOverview().days).toEqual(logBefore)
    const first = active.find(
      (n) => n.title === 'Scène 1' && n.parentId === active.find((c) => c.title === 'Un')?.id
    )
    expect(JSON.parse(session.getNode(first!.id).contentJson).content[0].content[1].marks).toEqual([
      { type: 'bold' }
    ])
    session.close()
  })

  it('exclusion, partie d’accueil et copie de sécurité', () => {
    const { session, file } = setup()
    const part = session.createNode({ kind: 'part', parentId: null, title: 'Livre I' })
    const loaded = loadImportFile(file)
    const options = initialOptions(loaded)
    const backups = session.listBackups().length
    const { change, result } = applyImport(session, loaded, {
      token: loaded.token,
      options,
      excluded: [3], // le chapitre « Deux »
      parentId: part.id
    })
    expect(result.chapters).toBe(1)
    const inPart = change.nodes.filter((n) => n.parentId === part.id).map((n) => n.title)
    expect(inPart).toEqual(['Un'])
    expect(session.listBackups().length).toBeGreaterThan(backups)
    session.close()
  })

  it('refuse un import vide ou tout écarté, et un parent invalide', () => {
    const { session, file } = setup()
    const loaded = loadImportFile(file)
    const options = initialOptions(loaded)
    const all = flattenPlan(buildPlan(loaded.document.blocks, options, 'x')).map(
      (f) => f.preview.key
    )
    expect(() =>
      applyImport(session, loaded, { token: loaded.token, options, excluded: all, parentId: null })
    ).toThrowError(/import-empty/)
    const scene = session.createNode({ kind: 'scene', parentId: null, title: 'S' })
    expect(() =>
      applyImport(session, loaded, {
        token: loaded.token,
        options,
        excluded: [],
        parentId: scene.id
      })
    ).toThrowError(/invalid-hierarchy/)
    expect(session.listNodes().filter((n) => !n.trashed)).toHaveLength(1) // rien d'ajouté
    session.close()
  })

  it('un import qui crée des parties va toujours à la racine', () => {
    const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
    const file = makeDocx([
      { text: 'Partie', style: 'Heading1' },
      { text: 'Chapitre', style: 'Titre2' },
      { text: 'Texte.' }
    ])
    const loaded = loadImportFile(file)
    const part = session.createNode({ kind: 'part', parentId: null, title: 'Existante' })
    const { change } = applyImport(session, loaded, {
      token: loaded.token,
      options: { ...OPTS, chapterLevel: 2 },
      excluded: [],
      parentId: part.id
    })
    const imported = change.nodes.find((n) => n.title === 'Partie')
    expect(imported?.parentId).toBeNull()
    session.close()
  })

  it('l’import en attente expire', () => {
    const { file } = setup()
    const pending = new PendingImport()
    const loaded = loadImportFile(file)
    pending.set(loaded)
    expect(pending.get(loaded.token)).toBe(loaded)
    pending.clear(loaded.token)
    expect(() => pending.get(loaded.token)).toThrowError(/import-expired/)
  })
})

describe('performance', () => {
  it('un roman de 300 000 mots, 300 chapitres se découpe vite', () => {
    const paragraph = 'mot '.repeat(100)
    const md = Array.from(
      { length: 300 },
      (_, i) =>
        `# Chapitre ${i + 1}\n\n${Array.from({ length: 10 }, () => paragraph).join('\n\n')}\n\n***\n\n${Array.from({ length: 10 }, () => paragraph).join('\n\n')}`
    ).join('\n\n')
    const start = Date.now()
    const blocks = parseMarkdown(md).blocks
    const flat = flattenPlan(buildPlan(blocks, OPTS, 'f'))
    expect(flat.filter((f) => f.node.kind === 'scene')).toHaveLength(600)
    expect(flat.reduce((n, f) => n + f.preview.words, 0)).toBe(600_000)
    expect(Date.now() - start).toBeLessThan(4000)
  })
})
