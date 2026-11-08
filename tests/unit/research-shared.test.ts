import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import {
  cleanFileName,
  filterResearchItems,
  formatFileSize,
  hostOf,
  isFileKind,
  normalizeWebUrl,
  sortResearchItems,
  titleFromFileName,
  type ResearchFilter,
  type ResearchItemSummary
} from '@shared/research'
import {
  parseFolderName,
  parseIdList,
  parseImportFiles,
  parseLinkInput,
  parseResearchCreate,
  parseResearchPatch,
  parseUrlField
} from '@shared/research-validation'
import { normalize } from '@renderer/lib/normalize'

function item(id: number, extra: Partial<ResearchItemSummary> = {}): ResearchItemSummary {
  return {
    id,
    kind: 'note',
    folderId: null,
    title: `Document ${id}`,
    url: '',
    source: '',
    caption: '',
    excerpt: '',
    fileName: '',
    fileSize: 0,
    tagIds: [],
    trashed: false,
    createdAt: `2026-05-0${id}T10:00:00.000Z`,
    updatedAt: `2026-05-0${id}T12:00:00.000Z`,
    ...extra
  }
}

const NO_FILTER: ResearchFilter = { folder: 'all', kinds: [], tagId: null, query: '' }

function code(fn: () => unknown): string | null {
  try {
    fn()
  } catch (error) {
    return error instanceof AppError ? error.code : 'other'
  }
  return null
}

describe('adresses web', () => {
  it('ajoute https:// et normalise', () => {
    expect(normalizeWebUrl('exemple.fr/page')).toBe('https://exemple.fr/page')
    expect(normalizeWebUrl('  https://Exemple.FR  ')).toBe('https://exemple.fr/')
    expect(normalizeWebUrl('http://exemple.fr/a?b=1#c')).toBe('http://exemple.fr/a?b=1#c')
    expect(normalizeWebUrl('//exemple.fr')).toBe('https://exemple.fr/')
  })

  it('refuse tout schéma autre que http(s)', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'file:///etc/passwd',
      'data:text/html,<b>x</b>',
      'ftp://exemple.fr',
      'mailto:a@b.fr',
      'vbscript:x'
    ]) {
      expect(normalizeWebUrl(bad)).toBeNull()
    }
  })

  it('refuse le vide, les espaces et les adresses trop longues', () => {
    expect(normalizeWebUrl('')).toBeNull()
    expect(normalizeWebUrl('deux mots')).toBeNull()
    expect(normalizeWebUrl(`https://exemple.fr/${'a'.repeat(2000)}`)).toBeNull()
    expect(normalizeWebUrl('https://')).toBeNull()
  })

  it('nom de domaine', () => {
    expect(hostOf('https://www.exemple.fr/a')).toBe('exemple.fr')
    expect(hostOf('pas une adresse')).toBe('')
  })
})

describe('fichiers', () => {
  it('nettoie le nom : pas de chemin, pas de caractère de contrôle', () => {
    expect(cleanFileName('../../etc/passwd')).toBe('passwd')
    expect(cleanFileName('C:\\Users\\moi\\carte.png')).toBe('carte.png')
    expect(cleanFileName('a\u0000b\nc.txt')).toBe('abc.txt')
    expect(cleanFileName('é'.repeat(300))).toHaveLength(200)
    expect(cleanFileName('/')).toBe('')
  })

  it("titre proposé : le nom sans l'extension", () => {
    expect(titleFromFileName('Carte du royaume.png')).toBe('Carte du royaume')
    expect(titleFromFileName('archive.tar.gz')).toBe('archive.tar')
    expect(titleFromFileName('.bashrc')).toBe('.bashrc')
    expect(titleFromFileName('sans-extension')).toBe('sans-extension')
  })

  it('taille lisible en français', () => {
    expect(formatFileSize(0)).toBe('0 o')
    expect(formatFileSize(1023)).toBe('1023 o')
    expect(formatFileSize(1536)).toBe('1,5 Ko')
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5,0 Mo')
    expect(formatFileSize(250 * 1024 * 1024)).toBe('250 Mo')
  })

  it('types écrits et types de fichier', () => {
    expect(isFileKind('note')).toBe(false)
    expect(isFileKind('url')).toBe(false)
    expect(isFileKind('quote')).toBe(false)
    expect(isFileKind('pdf')).toBe(true)
    expect(isFileKind('file')).toBe(true)
  })
})

describe('filtres et tri', () => {
  const items = [
    item(1, { title: 'Armes de siège', excerpt: 'Le trébuchet lance', folderId: 7, tagIds: [3] }),
    item(2, { kind: 'url', title: 'Article', url: 'https://exemple.fr/forteresse', folderId: 7 }),
    item(3, { kind: 'pdf', title: 'Traité', fileName: 'Château.PDF', tagIds: [3, 4] }),
    item(4, { kind: 'quote', title: 'Citation', source: 'Clausewitz', trashed: true })
  ]
  const run = (filter: Partial<ResearchFilter>) =>
    filterResearchItems(items, { ...NO_FILTER, ...filter }, normalize).map((i) => i.id)

  it('exclut toujours la corbeille', () => {
    expect(run({})).toEqual([1, 2, 3])
  })

  it('par dossier', () => {
    expect(run({ folder: 7 })).toEqual([1, 2])
    expect(run({ folder: 'none' })).toEqual([3])
    expect(run({ folder: 99 })).toEqual([])
  })

  it('par type et par étiquette', () => {
    expect(run({ kinds: ['url', 'pdf'] })).toEqual([2, 3])
    expect(run({ tagId: 3 })).toEqual([1, 3])
    expect(run({ tagId: 4 })).toEqual([3])
  })

  it('recherche : casse et accents ignorés, tous les mots, partout dans la liste légère', () => {
    expect(run({ query: normalize('TREBUCHET') })).toEqual([1])
    expect(run({ query: normalize('chateau') })).toEqual([3])
    expect(run({ query: normalize('forteresse exemple') })).toEqual([2])
    expect(run({ query: normalize('trebuchet forteresse') })).toEqual([])
    expect(run({ query: normalize('clausewitz') })).toEqual([]) // à la corbeille
  })

  it('combine les critères', () => {
    expect(run({ folder: 7, tagId: 3 })).toEqual([1])
  })

  it('tri', () => {
    const collate = (a: string, b: string): number => a.localeCompare(b, 'fr')
    const ids = (sort: Parameters<typeof sortResearchItems>[1]) =>
      sortResearchItems(items.slice(0, 3), sort, collate).map((i) => i.id)
    expect(ids('title')).toEqual([1, 2, 3])
    expect(ids('updated')).toEqual([3, 2, 1])
    expect(ids('created')).toEqual([3, 2, 1])
    expect(ids('kind')).toEqual([1, 2, 3]) // note, url, pdf
  })

  it('le tri ne modifie pas la liste d’origine', () => {
    const before = items.map((i) => i.id)
    sortResearchItems(items, 'updated', (a, b) => a.localeCompare(b))
    expect(items.map((i) => i.id)).toEqual(before)
  })
})

describe('validation des entrées', () => {
  it('création', () => {
    expect(parseResearchCreate({ kind: 'note', title: '  Titre  ', folderId: null })).toEqual({
      kind: 'note',
      title: 'Titre',
      folderId: null
    })
    expect(
      parseResearchCreate({ kind: 'url', title: 'x', folderId: 2, url: 'exemple.fr' })
    ).toEqual({
      kind: 'url',
      title: 'x',
      folderId: 2,
      url: 'https://exemple.fr/'
    })
    // Un type de fichier ne se crée pas sans fichier.
    expect(code(() => parseResearchCreate({ kind: 'pdf', title: 'x', folderId: null }))).toBe(
      'invalid-input'
    )
    expect(code(() => parseResearchCreate({ kind: 'note', title: 'x', folderId: 'a' }))).toBe(
      'invalid-input'
    )
    expect(code(() => parseResearchCreate(null))).toBe('invalid-input')
    expect(
      code(() =>
        parseResearchCreate({ kind: 'url', title: 'x', folderId: null, url: 'javascript:1' })
      )
    ).toBe('invalid-input')
  })

  it('modification : champs présents seulement, texte conservé tel quel', () => {
    expect(parseResearchPatch({})).toEqual({})
    expect(parseResearchPatch({ title: ' a ', body: ' b \n', folderId: null })).toEqual({
      title: ' a ',
      body: ' b \n',
      folderId: null
    })
    expect(parseResearchPatch({ url: '' })).toEqual({ url: '' })
    expect(parseResearchPatch({ url: 'exemple.fr' })).toEqual({ url: 'https://exemple.fr/' })
    expect(code(() => parseResearchPatch({ url: 'file:///x' }))).toBe('invalid-input')
    expect(code(() => parseResearchPatch({ title: 1 }))).toBe('invalid-input')
    expect(code(() => parseResearchPatch({ title: 'x'.repeat(301) }))).toBe('invalid-input')
    expect(code(() => parseResearchPatch({ body: 'x'.repeat(500_001) }))).toBe('invalid-input')
    expect(code(() => parseResearchPatch({ folderId: 0 }))).toBe('invalid-input')
    expect(code(() => parseResearchPatch([]))).toBe('invalid-input')
  })

  it('adresse', () => {
    expect(parseUrlField('   ')).toBe('')
    expect(code(() => parseUrlField(5))).toBe('invalid-input')
  })

  it('dossier, liens, identifiants', () => {
    expect(parseFolderName('  Histoire ')).toBe('Histoire')
    expect(code(() => parseFolderName('   '))).toBe('invalid-input')
    expect(code(() => parseFolderName('x'.repeat(81)))).toBe('invalid-input')
    expect(parseLinkInput({ itemId: 1, kind: 'node', targetId: 2 })).toEqual({
      itemId: 1,
      kind: 'node',
      targetId: 2
    })
    expect(code(() => parseLinkInput({ itemId: 1, kind: 'autre', targetId: 2 }))).toBe(
      'invalid-input'
    )
    expect(parseIdList([3, 1, 3])).toEqual([3, 1])
    expect(code(() => parseIdList([1, -2]))).toBe('invalid-input')
    expect(code(() => parseIdList('1'))).toBe('invalid-input')
  })

  it('fichiers déposés : nom nettoyé, contenu obligatoire, lot borné', () => {
    expect(parseImportFiles([{ name: '../a.txt', data: new Uint8Array([1]) }])).toEqual([
      { name: 'a.txt', data: new Uint8Array([1]) }
    ])
    expect(code(() => parseImportFiles([]))).toBe('invalid-input')
    expect(code(() => parseImportFiles([{ name: 'a.txt', data: 'texte' }]))).toBe('invalid-input')
    expect(code(() => parseImportFiles([{ name: '/', data: new Uint8Array(1) }]))).toBe(
      'invalid-input'
    )
    expect(
      code(() =>
        parseImportFiles(Array.from({ length: 51 }, () => ({ name: 'a', data: new Uint8Array(1) })))
      )
    ).toBe('invalid-input')
  })
})
