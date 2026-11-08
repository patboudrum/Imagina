// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { listZipEntries, readZipEntry } from '../../../src/main/data/zip-reader'
import { readDocxPreview } from '../../../src/main/data/research-preview'
import { makeDocx, makeZip } from './research-helpers'

describe('lecteur ZIP', () => {
  const zip = makeZip([
    { name: 'a.txt', data: Buffer.from('stocké') },
    { name: 'dossier/b.txt', data: Buffer.from('compressé '.repeat(50)), deflate: true }
  ])

  it('liste et lit des entrées stockées et compressées', () => {
    const entries = listZipEntries(zip)
    expect(entries.map((e) => e.name)).toEqual(['a.txt', 'dossier/b.txt'])
    expect(readZipEntry(zip, entries[0]!, 1000)?.toString()).toBe('stocké')
    expect(readZipEntry(zip, entries[1]!, 10_000)?.toString()).toBe('compressé '.repeat(50))
  })

  it('refuse une entrée plus grosse que la limite (archive piégée)', () => {
    const entries = listZipEntries(zip)
    expect(readZipEntry(zip, entries[1]!, 100)).toBeNull()
  })

  it('une taille annoncée mensongère ne contourne pas la limite', () => {
    const big = makeZip([{ name: 'bombe.xml', data: Buffer.alloc(5_000_000, 97), deflate: true }])
    const [entry] = listZipEntries(big)
    // L'archive prétend contenir 10 octets : la décompression reste bornée.
    expect(readZipEntry(big, { ...entry!, uncompressedSize: 10 }, 1000)).toBeNull()
  })

  it('un contenu qui n’est pas un ZIP, tronqué ou corrompu ne plante pas', () => {
    expect(listZipEntries(Buffer.from('pas un zip'))).toEqual([])
    expect(listZipEntries(Buffer.alloc(0))).toEqual([])
    expect(listZipEntries(zip.subarray(0, zip.length - 10))).toEqual([])
    const corrupted = Buffer.from(zip)
    corrupted.writeUInt32LE(0xffffffff, corrupted.length - 6) // décalage du répertoire central
    expect(listZipEntries(corrupted)).toEqual([])
    const [entry] = listZipEntries(zip)
    expect(readZipEntry(zip, { ...entry!, localOffset: 99999 }, 1000)).toBeNull()
    expect(readZipEntry(zip, { ...entry!, method: 99 }, 1000)).toBeNull()
  })
})

describe('aperçu DOCX', () => {
  it('titres, listes, tabulations, entités, paragraphes vides non répétés', () => {
    const { paragraphs, truncated } = readDocxPreview(makeDocx())
    expect(truncated).toBe(false)
    expect(paragraphs.map((p) => p.style)).toEqual(['h1', 'p', 'li', 'p', 'p'])
    expect(paragraphs[1]!.text).toBe('Un trébuchet lance 90\u00a0kg & plus.')
    expect(paragraphs[4]!.text).toBe('Fin\tde ligne')
  })

  it('n’exécute rien et ignore le balisage inconnu', () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>&lt;script&gt;alert(1)&lt;/script&gt;</w:t></w:r></w:p></w:body></w:document>'
    const docx = makeZip([{ name: 'word/document.xml', data: Buffer.from(xml) }])
    expect(readDocxPreview(docx).paragraphs).toEqual([
      { style: 'p', text: '<script>alert(1)</script>' }
    ])
  })

  it('un très long document est tronqué', () => {
    const paragraph = `<w:p><w:r><w:t>${'x'.repeat(1000)}</w:t></w:r></w:p>`
    const xml = `<w:document><w:body>${paragraph.repeat(400)}</w:body></w:document>`
    const docx = makeZip([{ name: 'word/document.xml', data: Buffer.from(xml), deflate: true }])
    const preview = readDocxPreview(docx)
    expect(preview.truncated).toBe(true)
    expect(preview.paragraphs.length).toBeLessThan(400)
  })
})
