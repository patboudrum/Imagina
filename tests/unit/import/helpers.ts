import { join } from 'node:path'
import { writeZipAtomic } from '../../../src/main/export/zip-writer'
import { tmpDir } from '../data/helpers'

const esc = (s: string): string => s.replace(/&/gu, '&amp;').replace(/</gu, '&lt;')

export interface DocxPara {
  text?: string
  style?: string
  bold?: boolean
  italic?: boolean
  num?: string
  raw?: string
}

/** Fabrique un .docx minimal (document, styles, numérotation) et retourne son chemin. */
export function makeDocx(paras: DocxPara[], extra: { footnote?: boolean } = {}): string {
  const body = paras
    .map((p) => {
      const pPr =
        (p.style ? `<w:pStyle w:val="${p.style}"/>` : '') +
        (p.num ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${p.num}"/></w:numPr>` : '')
      const rPr = `${p.bold ? '<w:b/>' : ''}${p.italic ? '<w:i/><w:bCs/>' : ''}`
      const runs =
        p.raw ??
        (p.text === undefined
          ? ''
          : `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(p.text)}</w:t></w:r>`)
      return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`
    })
    .join('')
  const footnote = extra.footnote ? '<w:p><w:r><w:footnoteReference w:id="2"/></w:r></w:p>' : ''
  const doc = `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}${footnote}</w:body></w:document>`
  const styles = `<w:styles xmlns:w="w">
    <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
    <w:style w:type="paragraph" w:styleId="Titre2"><w:name w:val="heading 2"/></w:style>
    <w:style w:type="paragraph" w:styleId="MonChapitre"><w:name w:val="Mon chapitre"/><w:basedOn w:val="Heading1"/></w:style>
    <w:style w:type="paragraph" w:styleId="Niveau3"><w:name w:val="Niveau trois"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>
    <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>
    <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/></w:style>
  </w:styles>`
  const numbering = `<w:numbering xmlns:w="w">
    <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
    <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
    <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
  </w:numbering>`
  const path = join(tmpDir(), 'manuscrit.docx')
  writeZipAtomic(path, (zip) => {
    zip.addFile('[Content_Types].xml', '<Types/>')
    zip.addFile('word/document.xml', doc)
    zip.addFile('word/styles.xml', styles)
    zip.addFile('word/numbering.xml', numbering)
  })
  return path
}
