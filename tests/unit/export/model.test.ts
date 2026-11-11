// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS, type ExportOptions } from '@shared/export'
import { buildBook, truncateBook } from '../../../src/main/export/model'
import { BOOK_WORDS } from '../../../src/main/export/labels'
import { registerTmpCleanup } from '../data/helpers'
import { makeFixture } from './helpers'

registerTmpCleanup()

const opts = (patch: Partial<ExportOptions> = {}): ExportOptions => ({
  ...DEFAULT_OPTIONS,
  ...patch
})

describe('modèle d’export : périmètre et filtres', () => {
  it('garde l’ordre de lecture, reprend les titres du Cartable, ignore les scènes vides et leurs titres', () => {
    const f = makeFixture()
    const book = buildBook(f.session.getExportSource(), opts(), BOOK_WORDS)
    const kinds = book.items.map((i) =>
      i.type === 'heading' ? `H:${i.text}` : `S:${i.scene.title}`
    )
    expect(kinds).toEqual([
      'H:Livre I',
      'H:La forêt',
      'S:Arrivée',
      'S:Nuit',
      'H:Le retour',
      'S:Retour'
    ])
    expect(book.scenes).toBe(3)
    expect(book.items.find((i) => i.type === 'heading')).toMatchObject({ level: 1, kind: 'part' })
    f.session.close()
  })

  it('suit le Cartable : « Prologue » puis « Chapitre 1 » restent tels quels, même en style numéroté', () => {
    const f = makeFixture()
    f.session.renameNode(f.ids.ch1, 'Prologue')
    f.session.renameNode(f.ids.ch2, 'Chapitre 1')
    const source = f.session.getExportSource()
    const texts = (style: ExportOptions['style']['chapterStyle']): string[] =>
      buildBook(
        source,
        opts({ style: { ...DEFAULT_OPTIONS.style, chapterStyle: style } }),
        BOOK_WORDS
      )
        .items.filter((i) => i.type === 'heading' && i.kind === 'chapter')
        .map((i) => (i.type === 'heading' ? i.text : ''))
    for (const style of ['title', 'number', 'number-title'] as const) {
      expect(texts(style)).toEqual(['Prologue', 'Chapitre 1'])
    }
    f.session.close()
  })

  it('numérote seulement les chapitres ordinaires, sans compter les prologues ni les épilogues', () => {
    const f = makeFixture()
    f.session.renameNode(f.ids.ch1, 'Prologue : l’enfant')
    f.session.renameNode(f.ids.ch2, 'La forêt')
    f.session.renameNode(f.ids.ch3, 'Épilogue')
    f.session.saveContent(
      f.ids.s4,
      JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fin.' }] }]
      })
    )
    const source = f.session.getExportSource()
    const heads = (style: ExportOptions['style']['chapterStyle']): string[] =>
      buildBook(
        source,
        opts({ style: { ...DEFAULT_OPTIONS.style, chapterStyle: style } }),
        BOOK_WORDS
      )
        .items.filter((i) => i.type === 'heading' && i.kind === 'chapter')
        .map((i) => (i.type === 'heading' ? i.text : ''))
    expect(heads('number-title')).toEqual([
      'Prologue : l’enfant',
      'Chapitre 1 — La forêt',
      'Épilogue'
    ])
    expect(heads('number')).toEqual(['Prologue : l’enfant', 'Chapitre 1', 'Épilogue'])
    expect(heads('title')).toEqual(['Prologue : l’enfant', 'La forêt', 'Épilogue'])
    f.session.close()
  })

  it('un titre « Chapitre 7 » donne le numéro : la suite continue à partir de lui', () => {
    const f = makeFixture()
    f.session.renameNode(f.ids.ch1, 'Chapitre 7')
    f.session.renameNode(f.ids.ch2, 'Le retour')
    const book = buildBook(
      f.session.getExportSource(),
      opts({ style: { ...DEFAULT_OPTIONS.style, chapterStyle: 'number-title' } }),
      BOOK_WORDS
    )
    const heads = book.items
      .filter((i) => i.type === 'heading' && i.kind === 'chapter')
      .map((i) => (i.type === 'heading' ? i.text : ''))
    expect(heads).toEqual(['Chapitre 7', 'Chapitre 8 — Le retour'])
    f.session.close()
  })

  it('un chapitre sélectionné inclut ses scènes ; une scène seule garde son titre de chapitre', () => {
    const f = makeFixture()
    const source = f.session.getExportSource()
    const chapter = buildBook(
      source,
      opts({ scope: { kind: 'nodes', ids: [f.ids.ch2] } }),
      BOOK_WORDS
    )
    expect(chapter.scenes).toBe(1)
    const scene = buildBook(source, opts({ scope: { kind: 'nodes', ids: [f.ids.s2] } }), BOOK_WORDS)
    expect(scene.items.map((i) => (i.type === 'heading' ? i.text : i.scene.title))).toEqual([
      'Livre I',
      'La forêt',
      'Nuit'
    ])
    f.session.close()
  })

  it('filtre par statut (celui de la scène, sinon celui de son chapitre) et « sans statut »', () => {
    const f = makeFixture()
    f.session.updateNodeMeta(f.ids.ch1, { statusId: f.statusDone })
    const source = f.session.getExportSource()
    // s1 a son propre statut (brouillon) ; s2 hérite de « Terminé » du chapitre 1 ; s3 est « Terminé ».
    const done = buildBook(source, opts({ statusIds: [f.statusDone] }), BOOK_WORDS)
    expect(
      done.items.filter((i) => i.type === 'scene').map((i) => i.type === 'scene' && i.scene.title)
    ).toEqual(['Nuit', 'Retour'])
    const none = buildBook(source, opts({ statusIds: [0] }), BOOK_WORDS)
    expect(none.scenes).toBe(0)
    expect(none.items).toHaveLength(0)
    f.session.close()
  })

  it('exclut la corbeille', () => {
    const f = makeFixture()
    f.session.trashNode(f.ids.ch2)
    const book = buildBook(f.session.getExportSource(), opts(), BOOK_WORDS)
    expect(book.scenes).toBe(2)
    expect(book.items.some((i) => i.type === 'heading' && i.text.includes('retour'))).toBe(false)
    f.session.close()
  })

  it('applique la typographie française sans changer le texte déjà correct', () => {
    const f = makeFixture()
    const source = f.session.getExportSource()
    const book = buildBook(source, opts(), BOOK_WORDS)
    const s2 = book.items.find((i) => i.type === 'scene' && i.scene.title === 'Nuit')
    const run =
      s2 && s2.type === 'scene' && s2.scene.blocks[0]?.t === 'p' ? s2.scene.blocks[0].runs[0] : null
    expect(run?.text).toBe('Il faisait nuit… « Vraiment » ?'.replace('» ?', '» ?'))
    const raw = buildBook(source, opts({ mode: 'draft' }), BOOK_WORDS)
    const r2 = raw.items.find((i) => i.type === 'scene' && i.scene.title === 'Nuit')
    expect(
      r2 && r2.type === 'scene' && r2.scene.blocks[0]?.t === 'p'
        ? r2.scene.blocks[0].runs[0]?.text
        : ''
    ).toBe('Il faisait nuit... "Vraiment" ?')
    f.session.close()
  })

  it('l’aperçu s’arrête au nombre de scènes demandé, les totaux restent ceux du livre entier', () => {
    const f = makeFixture()
    const whole = buildBook(f.session.getExportSource(), opts(), BOOK_WORDS)
    const book = truncateBook(whole, 1)
    expect(book.items.filter((i) => i.type === 'scene')).toHaveLength(1)
    expect(book.truncated).toBe(true)
    expect(book.scenes).toBe(3)
    expect(truncateBook(whole, 10).truncated).toBe(false)
    f.session.close()
  })
})
