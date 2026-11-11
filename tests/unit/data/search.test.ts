// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import { docBlocks, parseDoc } from '@shared/search-engine'
import {
  defaultSearchQuery,
  EXCLUDE_ALL,
  excludedKey,
  type ReplaceRequest,
  type SearchQuery,
  type SearchResults
} from '@shared/search'
import { openDatabase } from '../../../src/main/data/database'
import { ProjectSession } from '../../../src/main/data/project-session'
import { docOf, registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from './helpers'
import { makeDocx } from './research-helpers'

registerTmpCleanup()

function setup(): ProjectSession {
  let tick = Date.parse('2026-03-10T14:00:00')
  return ProjectSession.create(tmpDir(), SAMPLE_PROJECT, {
    now: () => new Date((tick += 1000))
  })
}

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : `autre: ${String(error)}`
  }
  return undefined
}

function query(text: string, extra: Partial<SearchQuery> = {}): SearchQuery {
  return { ...defaultSearchQuery(), text, ...extra }
}

function scene(
  session: ProjectSession,
  title: string,
  text: string,
  parentId: number | null = null
): number {
  const node = session.createNode({ kind: 'scene', parentId, title })
  session.saveContent(node.id, docOf(text))
  return node.id
}

function textOf(session: ProjectSession, id: number): string {
  return docBlocks(parseDoc(session.getNode(id).contentJson))
    .map((b) => b.text)
    .join('\n')
}

function titles(results: SearchResults): string[] {
  return results.groups.map((g) => g.title)
}

function replaceRequest(
  results: SearchResults,
  q: SearchQuery,
  replacement: string,
  excluded: string[] = []
): ReplaceRequest {
  return {
    query: q,
    replacement,
    excluded,
    revisions: Object.fromEntries(
      results.groups.filter((g) => g.target === 'node').map((g) => [String(g.id), g.revision])
    )
  }
}

describe('recherche : plan et manuscrit', () => {
  it('trouve dans le texte, le titre, le synopsis et les notes, dans l’ordre du plan', () => {
    const s = setup()
    const part = s.createNode({ kind: 'part', parentId: null, title: 'Première partie' })
    const chapter = s.createNode({ kind: 'chapter', parentId: part.id, title: 'La forêt' })
    const a = scene(s, 'Clairière', 'Une clairière dans la forêt.', chapter.id)
    const b = scene(s, 'Port', 'Le port dort.')
    s.updateNodeMeta(b, { synopsis: 'Retour de la FORÊT', notes: 'voir foret' })
    const results = s.search(query('forêt'))
    expect(titles(results)).toEqual(['La forêt', 'Clairière', 'Port'])
    const chapterGroup = results.groups[0]!
    expect(chapterGroup.hits.map((h) => h.field)).toEqual(['title'])
    const portGroup = results.groups[2]!
    expect(portGroup.hits.map((h) => h.field)).toEqual(['synopsis', 'notes'])
    expect(results.groups[1]!.path).toBe('Première partie › La forêt')
    expect(results.groups[1]!.id).toBe(a)
    expect(results.totalHits).toBe(4)
  })

  it('donne le contexte, le numéro de paragraphe et la position', () => {
    const s = setup()
    const id = scene(s, 'S', 'zéro')
    s.saveContent(id, docOf('premier', 'Le vieux phare brille', 'dernier'))
    const hit = s.search(query('phare')).groups[0]!.hits[0]!
    expect(hit.field).toBe('text')
    expect(hit.block).toBe(1)
    expect(hit.start).toBe(9)
    expect([hit.before, hit.match, hit.after]).toEqual(['Le vieux ', 'phare', ' brille'])
  })

  it('l’option de sources limite la zone', () => {
    const s = setup()
    const id = scene(s, 'Mer', 'Un navire.')
    s.updateNodeMeta(id, { synopsis: 'navire fantôme' })
    expect(s.search(query('navire', { sources: ['manuscript'] })).groups[0]!.hits).toHaveLength(1)
    expect(s.search(query('navire', { sources: ['outline'] })).groups[0]!.hits[0]!.field).toBe(
      'synopsis'
    )
    expect(s.search(query('navire', { sources: [] })).totalHits).toBe(0)
  })

  it('ignore la corbeille', () => {
    const s = setup()
    const id = scene(s, 'Perdue', 'un secret')
    scene(s, 'Gardée', 'un secret')
    s.trashNode(id)
    expect(titles(s.search(query('secret')))).toEqual(['Gardée'])
  })

  it('applique les filtres : statut, étiquette, point de vue, lieu, dates, portion, exclusion', () => {
    const s = setup()
    const part = s.createNode({ kind: 'part', parentId: null, title: 'P' })
    const ch1 = s.createNode({ kind: 'chapter', parentId: part.id, title: 'C1' })
    const ch2 = s.createNode({ kind: 'chapter', parentId: part.id, title: 'C2' })
    const a = scene(s, 'A', 'mot', ch1.id)
    const b = scene(s, 'B', 'mot', ch1.id)
    const c = scene(s, 'C', 'mot', ch2.id)
    const status = s.getStatuses()[2]!
    s.updateNodeMeta(a, { statusId: status.id, pov: 'Marie', location: 'Port-Brume' })
    s.updateNodeMeta(b, { pov: 'Élodie', location: 'Forêt' })
    s.createTag('Flash-back', '#aabbcc')
    const tag = s.getTags()[0]!
    s.setNodeTags(c, [tag.id])
    const run = (filters: Partial<SearchQuery['filters']>): string[] =>
      titles(s.search(query('mot', { filters: { ...defaultSearchQuery().filters, ...filters } })))

    expect(run({})).toEqual(['A', 'B', 'C'])
    expect(run({ statusIds: [status.id] })).toEqual(['A'])
    expect(run({ tagIds: [tag.id] })).toEqual(['C'])
    expect(run({ pov: 'marie' })).toEqual(['A'])
    expect(run({ pov: 'elodie' })).toEqual(['B']) // sans accents
    expect(run({ location: 'brume' })).toEqual(['A'])
    expect(run({ underNodeId: ch1.id })).toEqual(['A', 'B'])
    expect(run({ underNodeId: c })).toEqual(['C'])
    expect(run({ excludedNodeIds: [ch1.id] })).toEqual(['C']) // exclure un chapitre exclut ses scènes
    expect(run({ excludedNodeIds: [b] })).toEqual(['A', 'C'])
    expect(run({ modifiedFrom: '2026-03-11' })).toEqual([])
    expect(run({ modifiedFrom: '2026-03-10', modifiedTo: '2026-03-10' })).toEqual(['A', 'B', 'C'])
  })

  it('filtre par fiche présente dans la scène', () => {
    const s = setup()
    const category = s.getWorld().categories.find((c) => c.kind === 'character')!.id
    const rose = s.createEntity({ categoryId: category, name: 'Rose', parentId: null }).value
      .focusId!
    scene(s, 'Avec', 'Rose entre.')
    scene(s, 'Sans', 'Personne entre.')
    const run = (entityIds: number[]): string[] =>
      titles(s.search(query('entre', { filters: { ...defaultSearchQuery().filters, entityIds } })))
    expect(run([])).toEqual(['Avec', 'Sans'])
    expect(run([rose])).toEqual(['Avec'])
  })

  it('plafonne les occurrences détaillées mais compte tout', () => {
    const s = setup()
    scene(s, 'Beaucoup', 'a '.repeat(300))
    const g = s.search(
      query('a', { options: { ...defaultSearchQuery().options, wholeWord: true } })
    ).groups[0]!
    expect(g.hitCount).toBe(300)
    expect(g.hits).toHaveLength(100)
  })

  it('tronque proprement au plafond global, sans couper un élément en deux', () => {
    const s = setup()
    for (let i = 0; i < 30; i++) scene(s, `S${i}`, 'x '.repeat(100))
    const results = s.search(
      query('x', { options: { ...defaultSearchQuery().options, wholeWord: true } })
    )
    expect(results.truncated).toBe(true)
    expect(results.groups.every((g) => g.hitCount === 100)).toBe(true)
    expect(results.totalHits).toBe(results.groups.length * 100)
  })

  it('refuse un motif invalide', () => {
    const s = setup()
    expect(
      code(() =>
        s.search(query('(', { options: { ...defaultSearchQuery().options, regex: true } }))
      )
    ).toBe('search-invalid-pattern')
  })

  it('interrompt une expression catastrophique au lieu de figer', () => {
    const s = setup()
    scene(s, 'Piège', `${'a'.repeat(60)}b`)
    const started = Date.now()
    const outcome = code(() =>
      s.search(query('^(a+)+$', { options: { ...defaultSearchQuery().options, regex: true } }))
    )
    expect(outcome).toBe('search-timeout')
    expect(Date.now() - started).toBeLessThan(15_000)
    // La session reste utilisable.
    expect(s.search(query('aaa')).totalHits).toBe(20)
  }, 20_000)
})

describe('recherche : Monde et Recherche documentaire', () => {
  it('trouve dans les fiches (nom, surnoms, champs, questionnaire, champs libres, chronologie)', () => {
    const s = setup()
    const category = s.getWorld().categories.find((c) => c.kind === 'character')!
    const id = s.createEntity({ categoryId: category.id, name: 'Aldéran', parentId: null }).value
      .focusId!
    s.updateEntity(id, {
      aliases: ['le Vieux Loup'],
      summary: 'Un mage',
      fields: { appearance: 'Cicatrice sous l’œil' },
      answers: { q4: 'Il cache une cicatrice' },
      custom: [{ label: 'Signe', value: 'tatouage' }],
      timeline: [{ when: 'An 12', what: 'Perd un œil' }],
      notes: 'voir œil droit'
    })
    const fields = (text: string): string[] =>
      s
        .search(query(text, { sources: ['world'] }))
        .groups.flatMap((g) => g.hits.map((h) => h.field))
    expect(fields('aldéran')).toEqual(['name'])
    expect(fields('loup')).toEqual(['alias'])
    expect(fields('cicatrice')).toEqual(['field', 'answer'])
    expect(fields('tatouage')).toEqual(['custom'])
    expect(fields('perd')).toEqual(['timeline'])
    expect(fields('oeil')).toEqual(['field', 'timeline', 'notes'])
    const group = s.search(query('mage', { sources: ['world'] })).groups[0]!
    expect(group.target).toBe('entity')
    expect(group.path).toBe('Personnage')
  })

  it('trouve dans les documents de recherche, y compris le contenu d’un fichier Word et texte', () => {
    const s = setup()
    const note = s.createResearchItem({ kind: 'note', title: 'Armes', folderId: null })
    s.updateResearchItem(note.focusId!, { body: 'Le trébuchet est lourd.' })
    s.importResearchFiles(
      [
        { name: 'siege.docx', data: makeDocx() },
        { name: 'carnet.txt', data: Buffer.from('Ligne un\nLe trébuchet du roi\n', 'utf8') }
      ],
      null
    )
    const results = s.search(query('trebuchet', { sources: ['research'] }))
    expect(results.groups.map((g) => g.title).sort()).toEqual(['Armes', 'carnet', 'siege'])
    const docx = results.groups.find((g) => g.title === 'siege')!
    expect(docx.hits[0]).toMatchObject({ field: 'file', detail: 'content' })
    const text = results.groups.find((g) => g.title === 'carnet')!
    expect(text.hits[0]!.block).toBe(1) // numéro de ligne
  })

  it('indexe le contenu des fichiers d’un projet existant (avant la phase 8)', () => {
    const s = setup()
    s.importResearchFiles([{ name: 'a.txt', data: Buffer.from('mot rare', 'utf8') }], null)
    // Simule un projet créé avant l’index : on vide la table.
    ;(s as unknown as { db: { exec(sql: string): void } }).db.exec('DELETE FROM research_text')
    expect(s.search(query('rare', { sources: ['research'] })).totalHits).toBe(1)
  })

  it('les filtres du plan écartent le Monde et la Recherche', () => {
    const s = setup()
    s.createResearchItem({ kind: 'note', title: 'mot', folderId: null })
    scene(s, 'S', 'mot')
    const all = s.search(query('mot'))
    expect(all.groups.map((g) => g.target).sort()).toEqual(['node', 'research'])
    const filtered = s.search(
      query('mot', { filters: { ...defaultSearchQuery().filters, pov: 'x' } })
    )
    expect(filtered.groups).toEqual([])
  })

  it('ignore la corbeille des documents et des fiches', () => {
    const s = setup()
    const id = s.createResearchItem({ kind: 'note', title: 'mot', folderId: null }).focusId!
    s.trashResearchItem(id)
    expect(s.search(query('mot', { sources: ['research'] })).totalHits).toBe(0)
  })
})

describe('remplacement', () => {
  it('remplace dans les éléments de l’aperçu, met à jour compteurs et index, sans toucher au journal', () => {
    const s = setup()
    const a = scene(s, 'Rose et épines', 'Rose sourit. Rose part.')
    const b = scene(s, 'Autre', 'Rose est là.')
    s.updateNodeMeta(b, { synopsis: 'Rose arrive', notes: 'rose' })
    const q = query('rose', { sources: ['manuscript', 'outline'] })
    const preview = s.search(q, 'Lise')
    expect(preview.groups[0]!.hits[0]!.replacement).toBe('Lise')
    const wordsBefore = s.getWritingLog('2026-03-10')

    const outcome = s.replaceAll(replaceRequest(preview, q, 'Lise'))
    expect(outcome.hits).toBe(6)
    expect(outcome.nodes).toBe(2)
    expect(outcome.stale).toBe(0)
    expect(outcome.batchId).not.toBeNull()
    expect(outcome.change.contentChanged).toBe(true)
    expect(textOf(s, a)).toBe('Lise sourit. Lise part.')
    expect(s.getNode(a).title).toBe('Lise et épines')
    expect(s.getNode(b).synopsis).toBe('Lise arrive')
    expect(s.getNodeNotes(b)).toBe('Lise')
    expect(s.getWritingLog('2026-03-10')).toEqual(wordsBefore)
    // Index plein texte à jour.
    expect(s.searchNodeIds('lise')).toEqual([a, b])
    expect(s.searchNodeIds('rose')).toEqual([])
    // Une sauvegarde automatique a précédé l'écriture.
    expect(s.listBackups().some((x) => x.reason === 'auto')).toBe(true)
  })

  it('met à jour les compteurs de mots', () => {
    const s = setup()
    const a = scene(s, 'S', 'un deux')
    const q = query('deux')
    s.replaceAll(replaceRequest(s.search(q), q, 'très grand trois'))
    expect(s.getNode(a).wordCount).toBe(4)
  })

  it('respecte les occurrences et les éléments écartés', () => {
    const s = setup()
    const a = scene(s, 'A', 'x x')
    const b = scene(s, 'B', 'x')
    const q = query('x', { options: { ...defaultSearchQuery().options, wholeWord: true } })
    const results = s.search(q)
    const first = results.groups[0]!.hits[0]!
    const outcome = s.replaceAll(
      replaceRequest(results, q, 'y', [excludedKey(a, first.key), excludedKey(b, EXCLUDE_ALL)])
    )
    expect(outcome.hits).toBe(1)
    expect(textOf(s, a)).toBe('x y')
    expect(textOf(s, b)).toBe('x')
  })

  it('ne touche pas un élément modifié depuis l’aperçu', () => {
    const s = setup()
    const a = scene(s, 'A', 'chat')
    const b = scene(s, 'B', 'chat')
    const q = query('chat')
    const results = s.search(q)
    s.saveContent(a, docOf('chat noir')) // l'auteur continue d'écrire
    const outcome = s.replaceAll(replaceRequest(results, q, 'chien'))
    expect(outcome.stale).toBe(1)
    expect(outcome.nodes).toBe(1)
    expect(textOf(s, a)).toBe('chat noir')
    expect(textOf(s, b)).toBe('chien')
  })

  it('ne touche pas un élément absent de l’aperçu', () => {
    const s = setup()
    const a = scene(s, 'A', 'chat')
    const b = scene(s, 'B', 'chat')
    const q = query('chat')
    const request = replaceRequest(s.search(q), q, 'chien')
    delete request.revisions[String(a)]
    const outcome = s.replaceAll(request)
    expect(outcome.nodes).toBe(1)
    expect(textOf(s, a)).toBe('chat')
    expect(textOf(s, b)).toBe('chien')
  })

  it('ne remplace rien quand il n’y a rien à remplacer', () => {
    const s = setup()
    scene(s, 'A', 'chat')
    const q = query('zzz')
    const outcome = s.replaceAll(replaceRequest(s.search(q), q, 'x'))
    expect(outcome).toMatchObject({ batchId: null, hits: 0, nodes: 0 })
    expect(s.listReplaceBatches()).toEqual([])
  })

  it('un titre qui deviendrait vide ou trop long reste inchangé', () => {
    const s = setup()
    const a = scene(s, 'chat', 'chat')
    const q = query('chat', { sources: ['outline'] })
    s.replaceAll(replaceRequest(s.search(q), q, ''))
    expect(s.getNode(a).title).toBe('chat')
    s.replaceAll(replaceRequest(s.search(q), q, 'x'.repeat(400)))
    expect(s.getNode(a).title).toBe('chat')
  })

  it('refuse un motif invalide sans rien écrire', () => {
    const s = setup()
    const a = scene(s, 'A', 'chat')
    const q = query('(', { options: { ...defaultSearchQuery().options, regex: true } })
    expect(
      code(() =>
        s.replaceAll({ query: q, replacement: 'x', excluded: [], revisions: { [String(a)]: 'x' } })
      )
    ).toBe('search-invalid-pattern')
    expect(textOf(s, a)).toBe('chat')
  })

  it('conserve le lien vers une fiche quand le texte lié est remplacé', () => {
    const s = setup()
    const category = s.getWorld().categories.find((c) => c.kind === 'character')!.id
    const rose = s.createEntity({ categoryId: category, name: 'Rose', parentId: null }).value
      .focusId!
    const a = s.createNode({ kind: 'scene', parentId: null, title: 'S' }).id
    s.saveContent(
      a,
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Voici ' },
              {
                type: 'text',
                text: 'Rose',
                marks: [{ type: 'mention', attrs: { entityId: rose } }]
              }
            ]
          }
        ]
      })
    )
    const q = query('Rose', { sources: ['manuscript'] })
    s.replaceAll(replaceRequest(s.search(q), q, 'Ruby'))
    expect(s.getNode(a).contentJson).toContain('"entityId":' + rose)
    expect(textOf(s, a)).toBe('Voici Ruby')
    expect(s.getSceneEntities(a).some((e) => e.entityId === rose && e.linked > 0)).toBe(true)
  })

  it('refuse un motif qui s’exécute trop longtemps pendant le remplacement', () => {
    const s = setup()
    const a = scene(s, 'Piège', `${'a'.repeat(60)}b`)
    const q = query('^(a+)+$', { options: { ...defaultSearchQuery().options, regex: true } })
    expect(
      code(() =>
        s.replaceAll({
          query: q,
          replacement: 'x',
          excluded: [],
          revisions: { [String(a)]: s.getNode(a).updatedAt }
        })
      )
    ).toBe('search-timeout')
    expect(textOf(s, a)).toBe(`${'a'.repeat(60)}b`)
  }, 20_000)
})

describe('annulation d’un remplacement', () => {
  it('rend le texte, le titre, le synopsis et les notes d’avant', () => {
    const s = setup()
    const a = scene(s, 'Rose', 'Rose rit.')
    s.updateNodeMeta(a, { synopsis: 'Rose', notes: 'rose' })
    const q = query('rose', { sources: ['manuscript', 'outline'] })
    const outcome = s.replaceAll(replaceRequest(s.search(q), q, 'Lise'))
    expect(s.listReplaceBatches()).toMatchObject([
      { id: outcome.batchId, search: 'rose', replacement: 'Lise', hits: 4, nodes: 1, undone: false }
    ])
    const undo = s.undoReplace(outcome.batchId!)
    expect(undo).toMatchObject({ restored: 1, skipped: 0 })
    expect(undo.change.contentChanged).toBe(true)
    expect(textOf(s, a)).toBe('Rose rit.')
    expect(s.getNode(a).title).toBe('Rose')
    expect(s.getNode(a).synopsis).toBe('Rose')
    expect(s.getNodeNotes(a)).toBe('rose')
    expect(s.searchNodeIds('lise')).toEqual([])
    expect(s.listReplaceBatches()[0]!.undone).toBe(true)
    expect(code(() => s.undoReplace(outcome.batchId!))).toBe('replace-batch-not-found')
  })

  it('laisse tel quel un élément modifié depuis le remplacement', () => {
    const s = setup()
    const a = scene(s, 'A', 'chat')
    const b = scene(s, 'B', 'chat')
    const q = query('chat')
    const outcome = s.replaceAll(replaceRequest(s.search(q), q, 'chien'))
    s.saveContent(a, docOf('chien et plus encore')) // texte écrit après le remplacement
    const undo = s.undoReplace(outcome.batchId!)
    expect(undo).toMatchObject({ restored: 1, skipped: 1 })
    expect(textOf(s, a)).toBe('chien et plus encore')
    expect(textOf(s, b)).toBe('chat')
  })

  it('un élément supprimé définitivement n’empêche pas d’annuler les autres', () => {
    const s = setup()
    const a = scene(s, 'A', 'chat')
    const b = scene(s, 'B', 'chat')
    const q = query('chat')
    const outcome = s.replaceAll(replaceRequest(s.search(q), q, 'chien'))
    s.trashNode(a)
    s.purgeNode(a)
    expect(s.undoReplace(outcome.batchId!)).toMatchObject({ restored: 1, skipped: 0 })
    expect(textOf(s, b)).toBe('chat')
  })

  it('ne garde que les derniers remplacements', () => {
    const s = setup()
    scene(s, 'A', 'a0')
    for (let i = 0; i < 12; i++) {
      const q = query(`a${i}`)
      s.replaceAll(replaceRequest(s.search(q), q, `a${i + 1}`))
    }
    expect(s.listReplaceBatches()).toHaveLength(10)
  })

  it('refuse un remplacement inconnu', () => {
    expect(code(() => setup().undoReplace(99))).toBe('replace-batch-not-found')
  })
})

describe('recherches enregistrées', () => {
  it('crée, liste, renomme, met à jour et supprime', () => {
    const s = setup()
    const q = query('forêt', { options: { ...defaultSearchQuery().options, wholeWord: true } })
    const list = s.createSavedSearch('Forêts', q)
    expect(list).toHaveLength(1)
    expect(list[0]!.query).toEqual(q)
    expect(code(() => s.createSavedSearch('forêts', q))).toBe('already-exists')
    const id = list[0]!.id
    expect(s.updateSavedSearch(id, { name: 'Bois' })[0]!.name).toBe('Bois')
    const q2 = query('bois')
    expect(s.updateSavedSearch(id, { query: q2 })[0]!.query.text).toBe('bois')
    expect(code(() => s.updateSavedSearch(99, { name: 'x' }))).toBe('saved-search-not-found')
    expect(s.deleteSavedSearch(id)).toEqual([])
    expect(code(() => s.deleteSavedSearch(id))).toBe('saved-search-not-found')
  })

  it('survit à la fermeture et ignore une requête illisible', () => {
    const dir = tmpDir()
    const s = ProjectSession.create(dir, SAMPLE_PROJECT)
    s.createSavedSearch('Bonne', query('a'))
    s.createSavedSearch('Abîmée', query('b'))
    ;(s as unknown as { db: { exec(sql: string): void } }).db.exec(
      "UPDATE saved_search SET query = '{pas du json' WHERE name = 'Abîmée'"
    )
    const path = s.dir
    s.close()
    const reopened = ProjectSession.open(path)
    expect(reopened.listSavedSearches().map((x) => x.name)).toEqual(['Bonne'])
    reopened.close()
  })
})

describe('migration', () => {
  it('un projet de la phase 7 est migré sans perte et sans rien changer à ses données', () => {
    const dir = tmpDir()
    const s = ProjectSession.create(dir, SAMPLE_PROJECT)
    const id = scene(s, 'Avant', 'texte conservé')
    s.importResearchFiles([{ name: 'a.txt', data: Buffer.from('contenu', 'utf8') }], null)
    const path = s.dir
    s.close()
    const db = openDatabase(join(path, 'project.db'))
    for (const table of [
      'export_template',
      'writing_session',
      'replace_change',
      'replace_batch',
      'saved_search',
      'research_text'
    ]) {
      db.exec(`DROP TABLE ${table}`)
    }
    db.exec('PRAGMA user_version = 6')
    db.close()

    const reopened = ProjectSession.open(path)
    expect(reopened.getNode(id).title).toBe('Avant')
    expect(reopened.listSavedSearches()).toEqual([])
    // L'index du contenu des fichiers se reconstruit à la première recherche.
    expect(reopened.search(query('contenu', { sources: ['research'] })).totalHits).toBe(1)
    expect(reopened.search(query('conservé')).totalHits).toBe(1)
    reopened.close()
  })
})

describe('performance', () => {
  it('cherche dans un roman de 300 000 mots en un temps raisonnable', () => {
    const s = setup()
    const words = ['la', 'forêt', 'brume', 'chevalier', 'épée', 'rivière', 'nuit', 'silence']
    const paragraph = Array.from({ length: 80 }, (_, i) => words[i % words.length]).join(' ')
    // 300 scènes de 1 000 mots (12 paragraphes de ~80 mots).
    for (let i = 0; i < 300; i++) {
      const node = s.createNode({ kind: 'scene', parentId: null, title: `Scène ${i}` })
      s.saveContent(node.id, docOf(...Array.from({ length: 12 }, () => paragraph)))
    }
    // Cas le plus coûteux : aucune occurrence, donc tout le texte est parcouru.
    const measure = (q: SearchQuery): { ms: number; results: SearchResults } => {
      const started = performance.now()
      const results = s.search(q)
      return { ms: Math.round(performance.now() - started), results }
    }
    const options = defaultSearchQuery().options
    const plain = measure(query('dragonnier'))
    const accents = measure(query('forêt', { options: { ...options, wholeWord: true } }))
    const regex = measure(query('d[a-z]+nier\\b', { options: { ...options, regex: true } }))
    expect(plain.results.totalHits).toBe(0)
    expect(plain.ms).toBeLessThan(3_000)
    expect(accents.results.truncated).toBe(true)
    expect(regex.results.totalHits).toBe(0)
    console.info(
      `[perf] 300 scènes / 360 000 mots : sans résultat ${plain.ms} ms, mot entier avec accents ${accents.ms} ms, regex ${regex.ms} ms`
    )
  }, 60_000)
})
