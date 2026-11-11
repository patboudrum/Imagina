import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, DEFAULT_OPTIONS, type ExportOptions } from '@shared/export'
import { listZipEntries, readZipEntry } from '../../../src/main/data/zip-reader'
import {
  composeBook,
  renderPdfHtml,
  renderPreview,
  suggestedFileName,
  writeExportFile
} from '../../../src/main/export/export-service'
import { readCoverImage } from '../../../src/main/export/image'
import { registerTmpCleanup, tmpDir } from '../data/helpers'
import { makeFixture, type Fixture } from './helpers'

registerTmpCleanup()

const opts = (patch: Partial<ExportOptions> = {}): ExportOptions => ({
  ...DEFAULT_OPTIONS,
  ...patch
})

/** PNG 2×3 valide, construit ici (en-tête, données compressées, sommes de contrôle). */
function tinyPng(): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const out = Buffer.alloc(12 + data.length)
    out.writeUInt32BE(data.length, 0)
    out.write(type, 4, 'latin1')
    data.copy(out, 8)
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), data])), 8 + data.length)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(2, 0)
  header.writeUInt32BE(3, 4)
  header.set([8, 2, 0, 0, 0], 8) // 8 bits, RVB
  const rows = Buffer.concat([0, 1, 2].map(() => Buffer.from([0, 200, 80, 40, 200, 80, 40])))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function exportTo(
  f: Fixture,
  options: ExportOptions,
  cover = null as ReturnType<typeof readCoverImage>
): { path: string; bytes: number } {
  const book = composeBook(f.session.getExportSource(), options)
  const path = join(tmpDir(), `out.${options.format}`)
  const bytes = writeExportFile(path, book, options, cover)
  const outDir = process.env['IMAGINA_EXPORT_OUT']
  if (outDir) {
    mkdirSync(outDir, { recursive: true })
    writeFileSync(
      join(outDir, `${options.mode}-${cover ? 'cover-' : ''}out.${options.format}`),
      readFileSync(path)
    )
  }
  return { path, bytes }
}

function zipText(path: string): Map<string, string> {
  const data = readFileSync(path)
  const map = new Map<string, string>()
  for (const entry of listZipEntries(data)) {
    const content = readZipEntry(data, entry, 50_000_000)
    if (content === null) throw new Error(`entrée illisible : ${entry.name}`)
    map.set(entry.name, content.toString('utf8'))
  }
  return map
}

/** Lève si le document n'est pas du XML bien formé. */
function assertWellFormed(name: string, xml: string): void {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const error = doc.getElementsByTagName('parsererror')[0]
  if (error) {
    throw new Error(`${name} n'est pas du XML bien formé : ${error.textContent?.slice(0, 200)}`)
  }
}

describe('TXT et Markdown', () => {
  it('TXT final : titre, chapitres, séparateurs, aucune note', () => {
    const f = makeFixture()
    const { path } = exportTo(f, opts({ format: 'txt' }))
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('LES BRUMES D’AVAL')
    expect(text).toContain('par A. Test')
    expect(text).toContain('La forêt\n---')
    // Typographie : insécable avant « : », espaces fines dans les guillemets et avant « ? ».
    expect(text).toContain('Elle avança dans la forêt\u00a0: «\u202fQui va là\u202f?\u202f»')
    expect(text).toContain('Ligne un\nligne deux & <balise>')
    expect(text).toContain('> Citation *non* markdown')
    expect(text).toContain('- un\n- deux')
    expect(text).not.toContain('Synopsis')
    expect(text).not.toContain('brume')
    expect(text).not.toContain('Vide')
    f.session.close()
  })

  it('TXT brouillon : synopsis, notes, statut, numéros et titres de scène, marque BROUILLON', () => {
    const f = makeFixture()
    const { path } = exportTo(
      f,
      opts({
        format: 'txt',
        mode: 'draft',
        content: {
          ...DEFAULT_CONTENT,
          titlePage: false,
          synopsis: true,
          notes: true,
          status: true,
          sceneNumbers: true,
          sceneTitles: true,
          watermark: true
        }
      })
    )
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('*** BROUILLON ***')
    expect(text).toContain('[Scène 1 — Arrivée]')
    expect(text).toContain('[Synopsis] Elle entre dans la forêt.')
    expect(text).toContain('[Notes] Penser à la brume.')
    expect(text).toMatch(/\[Statut : .+\]/u)
    f.session.close()
  })

  it('Markdown : échappe les caractères spéciaux et garde gras / italique / souligné', () => {
    const f = makeFixture()
    const { path } = exportTo(f, opts({ format: 'md', content: { ...DEFAULT_CONTENT, toc: true } }))
    const md = readFileSync(path, 'utf8')
    expect(md).toContain('# Les Brumes d’Aval')
    expect(md).toContain('## Livre I')
    expect(md).toContain('### La forêt')
    expect(md).toContain('**avança**')
    expect(md).toContain('*<u>forêt</u>*')
    expect(md).toContain('ligne deux & \\<balise\\>')
    expect(md).toContain('> Citation \\*non\\* markdown')
    expect(md).toContain('## Table des matières')
    f.session.close()
  })
})

describe('HTML, aperçu et PDF', () => {
  it('HTML : échappé, structuré, sans script ni ressource externe', () => {
    const f = makeFixture()
    const { path } = exportTo(
      f,
      opts({ format: 'html', content: { ...DEFAULT_CONTENT, toc: true } })
    )
    const html = readFileSync(path, 'utf8')
    expect(html).toContain('<h1 id="h-')
    expect(html).toContain('class="chapter"')
    expect(html).toContain('ligne deux &amp; &lt;balise&gt;')
    expect(html).toContain('<strong>avança</strong>')
    expect(html).toContain('<u>forêt</u>')
    expect(html).toContain('Content-Security-Policy')
    expect(html).not.toMatch(/<script|http:\/\/|https:\/\//u)
    assertWellFormed(
      'html',
      html.replace('<!doctype html>', '').replace(/<meta charset="utf-8"\/>/u, '')
    )
    f.session.close()
  })

  it('l’aperçu est limité, tient dans un document autonome et annonce la troncature', () => {
    const f = makeFixture()
    const full = renderPreview(f.session.getExportSource(), opts(), null)
    expect(full.scenes).toBe(3)
    expect(full.truncated).toBe(false)
    expect(full.html).toContain('class="sheet"')
    const empty = renderPreview(f.session.getExportSource(), opts({ statusIds: [] }), null)
    expect(empty.scenes).toBe(0)
    expect(empty.html).toBe('')
    const plain = renderPreview(f.session.getExportSource(), opts({ format: 'txt' }), null)
    expect(plain.html).toContain('<pre>')
    f.session.close()
  })

  it('le filigrane n’apparaît qu’en brouillon', () => {
    const f = makeFixture()
    const content = { ...DEFAULT_CONTENT, watermark: true }
    const draft = renderPdfHtml(
      composeBook(f.session.getExportSource(), opts({ mode: 'draft', content })),
      opts({ mode: 'draft', content }),
      null
    )
    expect(draft).toContain('class="watermark"')
    const final = renderPdfHtml(
      composeBook(f.session.getExportSource(), opts({ content })),
      opts({ content }),
      null
    )
    expect(final).not.toContain('class="watermark"')
    f.session.close()
  })

  it('refuse un export vide', () => {
    const f = makeFixture()
    expect(() => composeBook(f.session.getExportSource(), opts({ statusIds: [] }))).toThrow()
    f.session.close()
  })

  it('propose un nom de fichier sûr', () => {
    const f = makeFixture()
    const source = f.session.getExportSource()
    expect(suggestedFileName(source, opts({ format: 'epub' }))).toBe('Les Brumes d’Aval.epub')
    expect(suggestedFileName(source, opts({ format: 'pdf', mode: 'draft' }))).toBe(
      'Les Brumes d’Aval (brouillon).pdf'
    )
    f.session.close()
  })
})

describe('DOCX', () => {
  it('produit un paquet Office valide : parties XML bien formées, styles, couverture', () => {
    const f = makeFixture()
    const cover = readCoverImage(tinyPng())
    expect(cover).toMatchObject({ ext: 'png', width: 2, height: 3 })
    const { path } = exportTo(
      f,
      opts({ format: 'docx', content: { ...DEFAULT_CONTENT, toc: true, cover: true } }),
      cover
    )
    const parts = zipText(path)
    for (const [name, content] of parts) {
      if (/\.(xml|rels)$/u.test(name)) assertWellFormed(name, content)
    }
    expect([...parts.keys()]).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'word/document.xml',
        'word/styles.xml',
        'word/_rels/document.xml.rels',
        'word/media/cover.png'
      ])
    )
    const document = parts.get('word/document.xml') ?? ''
    expect(document).toContain('w:pStyle w:val="Heading1"')
    expect(document).toContain('w:pStyle w:val="Heading2"')
    expect(document).toContain('La forêt')
    expect(document).toContain('<w:b/>')
    expect(document).toContain('<w:u w:val="single"/>')
    expect(document).toContain('TOC \\o "1-2"')
    expect(document).toContain('r:embed="rIdCover"')
    expect(document).toContain('ligne deux &amp; &lt;balise&gt;')
    f.session.close()
  })

  it('retire les caractères interdits en XML', () => {
    const f = makeFixture()
    f.session.saveContent(
      f.ids.s2,
      JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a\u0001b\u000cc' }] }]
      })
    )
    const { path } = exportTo(f, opts({ format: 'docx' }))
    const document = zipText(path).get('word/document.xml') ?? ''
    assertWellFormed('document.xml', document)
    expect(document).toContain('>abc<')
    f.session.close()
  })
})

describe('EPUB', () => {
  it('respecte la structure EPUB 3 : mimetype en premier et non compressé, manifeste complet, XHTML bien formé', () => {
    const f = makeFixture()
    const cover = readCoverImage(tinyPng())
    const { path } = exportTo(
      f,
      opts({ format: 'epub', content: { ...DEFAULT_CONTENT, toc: true, cover: true } }),
      cover
    )
    const data = readFileSync(path)
    const entries = listZipEntries(data)
    expect(entries[0]).toMatchObject({ name: 'mimetype', method: 0 })
    // Aucun champ supplémentaire dans l'en-tête du premier fichier (exigence EPUB).
    expect(data.readUInt16LE(28)).toBe(0)
    expect(data.subarray(30, 30 + 8).toString()).toBe('mimetype')

    const parts = zipText(path)
    expect(parts.get('mimetype')).toBe('application/epub+zip')
    for (const [name, content] of parts) {
      if (/\.(xml|xhtml|opf|ncx)$/u.test(name)) assertWellFormed(name, content)
    }
    const opf = parts.get('OEBPS/content.opf') ?? ''
    expect(opf).toContain('version="3.0"')
    expect(opf).toContain('<dc:title>Les Brumes d’Aval</dc:title>')
    expect(opf).toContain('<dc:language>fr</dc:language>')
    expect(opf).toContain('<dc:creator id="creator">A. Test</dc:creator>')
    expect(opf).toMatch(/dcterms:modified">\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ</u)
    expect(opf).toContain('properties="cover-image"')

    // Chaque élément du manifeste existe dans l'archive ; chaque itemref pointe un élément du manifeste.
    const manifest = new Map<string, string>()
    for (const m of opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/gu)) manifest.set(m[1]!, m[2]!)
    for (const href of manifest.values())
      expect(parts.has(`OEBPS/${href}`) || href.includes('images/')).toBe(true)
    for (const m of opf.matchAll(/<itemref idref="([^"]+)"/gu))
      expect(manifest.has(m[1]!)).toBe(true)
    expect(entries.some((e) => e.name === 'OEBPS/images/cover.png')).toBe(true)

    const nav = parts.get('OEBPS/nav.xhtml') ?? ''
    expect(nav).toContain('epub:type="toc"')
    expect(nav).toContain('Le retour')
    // Partie > chapitres : imbriqués.
    expect(nav).toMatch(/Livre I<\/a><ol>/u)
    expect(parts.get('OEBPS/text/c002.xhtml')).toContain('La forêt')
    expect(parts.get('OEBPS/text/c002.xhtml')).toContain('<strong>avança</strong>')
    f.session.close()
  })

  it('retire les caractères interdits en XML (un seul rendrait un chapitre illisible)', () => {
    const f = makeFixture()
    f.session.saveContent(
      f.ids.s2,
      JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a\u0001b\u000cc\ufffe' }] }]
      })
    )
    const { path } = exportTo(f, opts({ format: 'epub' }))
    const parts = zipText(path)
    for (const [name, content] of parts) {
      if (/\.(xml|xhtml|opf|ncx)$/u.test(name)) assertWellFormed(name, content)
    }
    expect(parts.get('OEBPS/text/c002.xhtml')).toContain('>abc<')
    f.session.close()
  })

  it('un livre sans chapitres (une scène seule) a tout de même un sommaire et une lecture', () => {
    const f = makeFixture()
    const source = f.session.getExportSource()
    source.nodes = source.nodes
      .filter((n) => n.kind === 'scene')
      .map((n) => ({ ...n, parentId: null }))
    const book = composeBook(source, opts({ format: 'epub' }))
    const path = join(tmpDir(), 'solo.epub')
    writeExportFile(
      path,
      book,
      opts({ format: 'epub', content: { ...DEFAULT_CONTENT, titlePage: false } }),
      null
    )
    const parts = zipText(path)
    expect(parts.get('OEBPS/nav.xhtml')).toContain('<a href=')
    expect(parts.get('OEBPS/content.opf')).toContain('<itemref idref="c001"/>')
    f.session.close()
  })
})
