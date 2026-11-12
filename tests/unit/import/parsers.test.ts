import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadImportFile } from '../../../src/main/import/import-service'
import { parseDocx } from '../../../src/main/import/docx-import'
import { parseMarkdown } from '../../../src/main/import/markdown-import'
import { cleanRuns, detectedLevel, isBreakText, runsText } from '../../../src/main/import/model'
import { decodeText, parseText } from '../../../src/main/import/text-import'
import { readFileSync } from 'node:fs'
import { registerTmpCleanup, tmpDir } from '../data/helpers'
import { makeDocx } from './helpers'

registerTmpCleanup()

const texts = (doc: { blocks: { t: string; runs?: { text: string }[] }[] }): string[] =>
  doc.blocks.map((b) => (b.t === 'break' ? '***' : runsText((b.runs ?? []) as never)))

describe('nettoyage et titres', () => {
  it('normalise, regroupe et rogne', () => {
    const runs = cleanRuns([
      { text: '  Bonjour\t  ' },
      { text: 'le ', bold: true },
      { text: 'monde  ', bold: true },
      { text: '', br: true },
      { text: ' suite ' }
    ])
    expect(runs.map((r) => r.text)).toEqual(['Bonjour ', 'le monde', '', 'suite'])
    expect(cleanRuns([{ text: '  \t ' }])).toEqual([])
  })

  it('reconnaît les séparateurs de scène écrits à la main', () => {
    for (const s of ['***', '* * *', '---', '___', '#', '❦', '*', '· · ·'])
      expect(isBreakText(s)).toBe(true)
    for (const s of ['Bonjour', '— Oui.', '*texte*', '--']) expect(isBreakText(s)).toBe(false)
  })

  it('repère les titres de chapitres et de parties', () => {
    expect(detectedLevel('Chapitre 3')).toBe(102)
    expect(detectedLevel('CHAPITRE IV : La nuit')).toBe(102)
    expect(detectedLevel('Prologue')).toBe(102)
    expect(detectedLevel('Épilogue — La fin')).toBe(102)
    expect(detectedLevel('XII')).toBe(102)
    expect(detectedLevel('12.')).toBe(102)
    expect(detectedLevel('Partie II')).toBe(101)
    expect(detectedLevel('Deuxième partie')).toBe(101)
    expect(detectedLevel('Livre premier')).toBe(101)
    expect(detectedLevel('Il arriva au chapitre trois de sa vie.')).toBeNull()
    expect(
      detectedLevel(
        'Prologue de ma vie est un texte long qui continue encore et encore sans fin visible ici'
      )
    ).toBeNull()
    expect(detectedLevel('Partie civile')).toBeNull()
  })
})

describe('texte brut', () => {
  it('une ligne = un paragraphe ; les lignes vides sont ignorées', () => {
    const doc = parseText('Un.\n\n\nDeux.\n— Trois.\n* * *\nQuatre.')
    expect(texts(doc)).toEqual(['Un.', 'Deux.', '— Trois.', '***', 'Quatre.'])
  })

  it('rejoint les lignes d’un texte à retour forcé', () => {
    const line = (n: number): string =>
      `ceci est une ligne d'un texte coupé à la main numéro ${n} ici`
    const text = [1, 2, 3, 4, 5, 6]
      .map((n) => `${line(n)}\n${line(n)}\n${line(n)} fin.`)
      .join('\n\n')
    const doc = parseText(text)
    expect(doc.blocks).toHaveLength(6)
    expect(texts(doc)[0]).toContain('numéro 1 ici ceci est')
  })

  it('décode UTF-8, BOM, UTF-16 et Windows-1252', () => {
    expect(decodeText(Buffer.from('é', 'utf8'))).toEqual({ text: 'é', encoding: null })
    expect(decodeText(Buffer.from([0xef, 0xbb, 0xbf, 0x61])).text).toBe('a')
    expect(decodeText(Buffer.from([0xe9, 0x74, 0xe9]))).toEqual({
      text: 'été',
      encoding: 'Windows-1252'
    })
    expect(decodeText(Buffer.from([0xff, 0xfe, 0x61, 0x00, 0xe9, 0x00]))).toEqual({
      text: 'aé',
      encoding: 'UTF-16'
    })
  })
})

describe('Markdown', () => {
  it('titres, paragraphes, séparateurs, citations, listes', () => {
    const doc = parseMarkdown(
      '---\ntitre: x\n---\n# Un\n\nPremière ligne\nsuite.\n\n* * *\n\n## Sous\n\n> citation\n\n- a\n- b\n\n1. c\n\nTitre souligné\n===\n'
    )
    const kinds = doc.blocks.map((b) => b.t)
    expect(kinds).toEqual(['heading', 'p', 'break', 'heading', 'quote', 'list', 'list', 'heading'])
    expect(runsText((doc.blocks[1] as unknown as { runs: never }).runs)).toBe(
      'Première ligne suite.'
    )
    expect((doc.blocks[0] as { level: number }).level).toBe(1)
    expect((doc.blocks[6] as { ordered: boolean }).ordered).toBe(true)
  })

  it('gras, italique, souligné, échappements, liens et images', () => {
    const doc = parseMarkdown(
      'Un **gras** et *italique*, ***les deux***, <u>sous</u>, \\*non\\*, [lien](http://x.fr) ![alt](i.png)'
    )
    const runs = (
      doc.blocks[0] as {
        runs: { text: string; bold?: boolean; italic?: boolean; underline?: boolean }[]
      }
    ).runs
    expect(runs.find((r) => r.text === 'gras')?.bold).toBe(true)
    expect(runs.find((r) => r.text === 'italique')?.italic).toBe(true)
    const both = runs.find((r) => r.text === 'les deux')
    expect(both?.bold && both.italic).toBe(true)
    expect(runs.find((r) => r.text === 'sous')?.underline).toBe(true)
    const all = runs.map((r) => r.text).join('')
    expect(all).toContain('*non*')
    expect(all).toContain('lien')
    expect(all).not.toContain('http')
    expect(doc.warnings.images).toBe(1)
  })

  it('ignore le HTML et les commentaires, garde les sauts de ligne forcés', () => {
    const doc = parseMarkdown('<div>texte</div> <!-- note -->\nligne  \nsuivante')
    const runs = (doc.blocks[0] as { runs: { text: string; br?: boolean }[] }).runs
    expect(runs.some((r) => r.br)).toBe(true)
    expect(runs.map((r) => r.text).join('')).not.toContain('<')
  })

  it('ne boucle pas sur des constructions pathologiques', () => {
    const nasty = [
      '>'.repeat(500),
      '*'.repeat(5000),
      '['.repeat(3000),
      '- '.repeat(2000),
      '_a'.repeat(3000)
    ].join('\n')
    const start = Date.now()
    parseMarkdown(nasty)
    expect(Date.now() - start).toBeLessThan(3000)
  })
})

describe('Word (.docx)', () => {
  it('titres par style, par héritage et par niveau hiérarchique', () => {
    const path = makeDocx([
      { text: 'Mon livre', style: 'Title' },
      { text: 'Partie un', style: 'Heading1' },
      { text: 'Chapitre A', style: 'Titre2' },
      { text: 'Hérité', style: 'MonChapitre' },
      { text: 'Niveau 3', style: 'Niveau3' },
      { text: 'Du texte.' }
    ])
    const doc = parseDocx(readFileSync(path))
    expect(doc.blocks.map((b) => (b.t === 'heading' ? b.level : b.t))).toEqual([0, 1, 2, 1, 3, 'p'])
  })

  it('mise en forme, listes, citations et séparateurs', () => {
    const path = makeDocx([
      { text: 'Gras', bold: true },
      { text: 'Italique', italic: true },
      { text: 'a', num: '1' },
      { text: 'b', num: '1' },
      { text: 'un', num: '2' },
      { text: 'Citée', style: 'Quote' },
      { text: '* * *' }
    ])
    const doc = parseDocx(readFileSync(path))
    expect(doc.blocks.map((b) => b.t)).toEqual(['p', 'p', 'list', 'list', 'quote', 'break'])
    expect((doc.blocks[0] as { runs: { bold?: boolean }[] }).runs[0]?.bold).toBe(true)
    expect((doc.blocks[1] as { runs: { italic?: boolean }[] }).runs[0]?.italic).toBe(true)
    expect((doc.blocks[2] as { ordered: boolean; items: unknown[] }).items).toHaveLength(2)
    expect((doc.blocks[3] as { ordered: boolean }).ordered).toBe(true)
  })

  it('texte supprimé (révisions) ignoré, avertissements comptés', () => {
    const path = makeDocx(
      [
        {
          raw: '<w:r><w:t>Gardé</w:t></w:r><w:del><w:r><w:delText>Supprimé</w:delText></w:r></w:del>'
        },
        { raw: '<w:r><w:drawing/></w:r><w:r><w:t>Image</w:t></w:r>' }
      ],
      { footnote: true }
    )
    const doc = parseDocx(readFileSync(path))
    expect(texts(doc)).toEqual(['Gardé', 'Image'])
    expect(doc.warnings.images).toBe(1)
    expect(doc.warnings.footnotes).toBe(1)
  })

  it('refuse un fichier qui n’est pas un document Word', () => {
    expect(() => parseDocx(Buffer.from('pas un zip'))).toThrow()
  })
})

describe('chargement d’un fichier', () => {
  it('reconnaît le format, refuse le binaire, les anciens formats et le vide', () => {
    const dir = tmpDir()
    const write = (name: string, data: string | Buffer): string => {
      const p = join(dir, name)
      writeFileSync(p, data)
      return p
    }
    expect(loadImportFile(write('a.txt', 'Bonjour.')).format).toBe('txt')
    expect(loadImportFile(write('a.md', '# T\n\nx')).format).toBe('md')
    expect(loadImportFile(makeDocx([{ text: 'x' }])).format).toBe('docx')
    expect(() => loadImportFile(write('a.doc', 'x'))).toThrowError(/import-unreadable/)
    expect(() => loadImportFile(write('a.rtf', '{\\rtf1}'))).toThrowError(/import-unreadable/)
    expect(() => loadImportFile(write('b.txt', Buffer.from([1, 0, 2, 0, 3])))).toThrowError(
      /import-unreadable/
    )
    expect(() => loadImportFile(write('c.docx', 'pas un zip'))).toThrowError(/import-unreadable/)
    expect(() => loadImportFile(write('d.txt', '   \n\n  '))).toThrowError(/import-empty/)
    expect(() => loadImportFile(join(dir, 'absent.txt'))).toThrowError(/io-error/)
  })
})
