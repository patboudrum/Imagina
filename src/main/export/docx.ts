import {
  PAGE_DIMENSIONS_MM,
  SEPARATOR_TEXT,
  effectiveOptions,
  type ExportOptions
} from '@shared/export'
import { escapeHtml } from './html'
import type { CoverImage } from './image'
import { EXPORT_WORDS, sceneLabel } from './labels'
import { tocEntries, type Block, type Book, type BookScene, type Run } from './model'
import type { ZipWriter } from './zip-writer'

/**
 * DOCX (Office Open XML) écrit à la main : styles Word réels (Titre 1, Titre 2, Citation…), table
 * des matières native, numéros de page et en-tête. Aucune dépendance.
 */

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'

const FONT_NAMES = { serif: 'Times New Roman', sans: 'Arial', mono: 'Courier New' } as const

function xml(text: string): string {
  return escapeHtml(text)
}

const twips = (mm: number): number => Math.round(mm * 56.6929)

function runXml(run: Run, extra = ''): string {
  if (run.br) return '<w:r><w:br/></w:r>'
  // Ordre imposé par le schéma : gras, italique, couleur (extra), souligné.
  const props = `${run.bold ? '<w:b/>' : ''}${run.italic ? '<w:i/>' : ''}${extra}${
    run.underline ? '<w:u w:val="single"/>' : ''
  }`
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(run.text)}</w:t></w:r>`
}

function paragraph(style: string, content: string, props = ''): string {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${props}</w:pPr>${content}</w:p>`
}

function textParagraph(style: string, text: string, props = ''): string {
  return paragraph(style, runXml({ text }), props)
}

function blockXml(
  block: Block,
  first: { value: boolean },
  separator: string,
  quote = false
): string[] {
  switch (block.t) {
    case 'p': {
      const style = quote ? 'Quote' : first.value ? 'BodyFirst' : 'Body'
      first.value = false
      return [paragraph(style, block.runs.map((r) => runXml(r)).join(''))]
    }
    case 'h': {
      first.value = true
      return [paragraph(`Heading${3 + block.level}`, block.runs.map((r) => runXml(r)).join(''))]
    }
    case 'quote':
      return block.blocks.flatMap((b) => blockXml(b, first, separator, true))
    case 'list': {
      first.value = false
      return block.items.flatMap((item, i) => {
        const bullet = block.ordered ? `${i + 1}.\t` : '•\t'
        return item.map((b, j) => {
          const runs = b.t === 'p' ? b.runs.map((r) => runXml(r)).join('') : runXml({ text: '' })
          return paragraph('ListItem', `${j === 0 ? runXml({ text: bullet }) : ''}${runs}`)
        })
      })
    }
    case 'break':
      first.value = true
      return [separator]
  }
}

function sceneXml(
  scene: BookScene,
  options: ExportOptions,
  separator: string,
  withSeparator: boolean
): string {
  const { content } = effectiveOptions(options)
  const out: string[] = []
  if (withSeparator) out.push(separator)
  const label = sceneLabel(scene.number, scene.title, content.sceneNumbers, content.sceneTitles)
  if (label) out.push(textParagraph('SceneTitle', label))
  const meta = (name: string, text: string): string =>
    paragraph('Meta', `${runXml({ text: `${name} : `, bold: true })}${runXml({ text })}`)
  if (content.status && scene.status) out.push(meta(EXPORT_WORDS.status, scene.status))
  if (content.synopsis && scene.synopsis.trim())
    out.push(meta(EXPORT_WORDS.synopsis, scene.synopsis.trim()))
  if (content.notes && scene.notes.trim()) out.push(meta(EXPORT_WORDS.notes, scene.notes.trim()))
  const first = { value: true }
  for (const block of scene.blocks) out.push(...blockXml(block, first, separator))
  return out.join('')
}

function coverXml(image: CoverImage, options: ExportOptions): string {
  const { style } = effectiveOptions(options)
  const page = PAGE_DIMENSIONS_MM[style.pageSize]
  const maxW = (page.width - 2 * style.marginMm) * 36000
  const maxH = (page.height - 2 * style.marginMm - 10) * 36000
  const scale = Math.min(maxW / image.width, maxH / image.height)
  const cx = Math.max(1, Math.round(image.width * scale))
  const cy = Math.max(1, Math.round(image.height * scale))
  return (
    '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing>' +
    `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="1" name="${EXPORT_WORDS.cover}" descr="${EXPORT_WORDS.cover}"/>` +
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="cover"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="rIdCover"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
    '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  )
}

const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'

function tocXml(book: Book): string {
  const entries = tocEntries(book)
  if (entries.length === 0) return ''
  // Champ TOC natif : Word peut le mettre à jour (clic droit) ; il est déjà rempli, sans numéros de page.
  const rows = entries.map((h, i) => {
    const style = h.level === 2 ? 'TOC2' : 'TOC1'
    const begin =
      i === 0
        ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>'
        : ''
    const end = i === entries.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''
    return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${begin}${runXml({ text: h.text })}${end}</w:p>`
  })
  return textParagraph('TOCHeading', EXPORT_WORDS.toc) + rows.join('') + pageBreak
}

function documentXml(book: Book, rawOptions: ExportOptions, cover: CoverImage | null): string {
  const options = effectiveOptions(rawOptions)
  const { content, style } = options
  const page = PAGE_DIMENSIONS_MM[style.pageSize]
  const separator =
    style.sceneSeparator === 'blank'
      ? paragraph('SceneSep', runXml({ text: '' }))
      : textParagraph('SceneSep', SEPARATOR_TEXT[style.sceneSeparator])
  const body: string[] = []

  const withCover = content.cover && cover !== null
  const margin = twips(style.marginMm)
  const pageProps =
    `<w:pgSz w:w="${twips(page.width)}" w:h="${twips(page.height)}"/>` +
    `<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="${Math.round(margin / 2)}" w:footer="${Math.round(margin / 2)}" w:gutter="0"/>`
  // Couverture et page de titre forment une première section, sans en-tête ni numéro de page ;
  // la numérotation recommence à 1 avec le corps du livre.
  const front: string[] = []
  if (withCover && cover) front.push(coverXml(cover, options))
  if (content.titlePage) {
    if (front.length > 0) front.push(pageBreak)
    front.push(textParagraph('Title', book.title))
    if (book.author.trim())
      front.push(textParagraph('Author', `${EXPORT_WORDS.by} ${book.author.trim()}`))
  }
  const hasFrontPage = front.length > 0
  if (hasFrontPage) {
    body.push(...front)
    body.push(
      '<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rIdHeaderFront"/><w:footerReference w:type="default" r:id="rIdFooterFront"/>' +
        `${pageProps}</w:sectPr></w:pPr></w:p>`
    )
  }
  if (content.toc) body.push(tocXml(book))

  let previousWasScene = false
  for (const item of book.items) {
    if (item.type === 'heading') {
      const keep = style.chapterPageBreak ? '<w:pageBreakBefore/>' : ''
      body.push(paragraph(`Heading${item.level}`, runXml({ text: item.text }), keep))
      const meta = (name: string, text: string): string =>
        paragraph('Meta', `${runXml({ text: `${name} : `, bold: true })}${runXml({ text })}`)
      if (content.status && item.status) body.push(meta(EXPORT_WORDS.status, item.status))
      if (content.synopsis && item.synopsis.trim())
        body.push(meta(EXPORT_WORDS.synopsis, item.synopsis.trim()))
      if (content.notes && item.notes.trim()) body.push(meta(EXPORT_WORDS.notes, item.notes.trim()))
      previousWasScene = false
    } else {
      body.push(sceneXml(item.scene, options, separator, previousWasScene))
      previousWasScene = true
    }
  }

  const sect =
    '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/>' +
    `${pageProps}${hasFrontPage ? '<w:pgNumType w:start="1"/>' : ''}</w:sectPr>`

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${body.join('')}${sect}</w:body></w:document>`
}

function stylesXml(rawOptions: ExportOptions): string {
  const { style } = effectiveOptions(rawOptions)
  const font = FONT_NAMES[style.fontFamily]
  const size = Math.round(style.fontSize * 2)
  const line = Math.round(style.lineHeight * 240)
  const indent = style.paragraphIndent ? twips(10) : 0
  const jc = style.justify ? 'both' : 'left'
  const fonts = (name: string): string =>
    `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}" w:eastAsia="${name}"/>`
  const def = (
    id: string,
    name: string,
    opts: { based?: string; next?: string; ppr?: string; rpr?: string; q?: boolean } = {}
  ): string =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>` +
    `${opts.based ? `<w:basedOn w:val="${opts.based}"/>` : ''}` +
    `${opts.next ? `<w:next w:val="${opts.next}"/>` : ''}${opts.q ? '<w:qFormat/>' : ''}` +
    `${opts.ppr ? `<w:pPr>${opts.ppr}</w:pPr>` : ''}${opts.rpr ? `<w:rPr>${opts.rpr}</w:rPr>` : ''}</w:style>`
  const heading = (
    id: string,
    name: string,
    level: number,
    sizeHp: number,
    before: number
  ): string =>
    def(id, name, {
      based: 'Normal',
      next: 'BodyFirst',
      q: true,
      ppr: `<w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="240" w:line="276" w:lineRule="auto"/><w:jc w:val="center"/><w:outlineLvl w:val="${level}"/>`,
      rpr: `<w:b/><w:sz w:val="${sizeHp}"/><w:szCs w:val="${sizeHp}"/>`
    })
  const inner = (id: string, name: string, level: number, sizeHp: number): string =>
    def(id, name, {
      based: 'Normal',
      next: 'BodyFirst',
      q: true,
      ppr: `<w:keepNext/><w:spacing w:before="240" w:after="120" w:line="276" w:lineRule="auto"/><w:jc w:val="left"/><w:outlineLvl w:val="${level}"/>`,
      rpr: `<w:b/><w:sz w:val="${sizeHp}"/><w:szCs w:val="${sizeHp}"/>`
    })
  const sans = fonts(FONT_NAMES.sans)

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${NS}>
<w:docDefaults><w:rPrDefault><w:rPr>${fonts(font)}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="fr-FR" w:eastAsia="fr-FR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${def('Body', 'Corps de texte', { based: 'Normal', q: true, ppr: `<w:ind w:firstLine="${indent}"/><w:jc w:val="${jc}"/>` })}
${def('BodyFirst', 'Corps de texte (début)', { based: 'Body', q: true, ppr: '<w:ind w:firstLine="0"/>' })}
${heading('Heading1', 'heading 1', 0, 36, 480)}
${heading('Heading2', 'heading 2', 1, 30, 360)}
${inner('Heading4', 'heading 4', 3, 26)}
${inner('Heading5', 'heading 5', 4, 24)}
${inner('Heading6', 'heading 6', 5, 22)}
${def('Title', 'Title', { based: 'Normal', next: 'Author', q: true, ppr: '<w:spacing w:before="4200" w:after="480" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>', rpr: '<w:b/><w:sz w:val="64"/><w:szCs w:val="64"/>' })}
${def('Author', 'Author', { based: 'Normal', q: true, ppr: '<w:spacing w:before="240" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>', rpr: '<w:sz w:val="32"/><w:szCs w:val="32"/>' })}
${def('SceneSep', 'Séparateur de scène', { based: 'Normal', next: 'BodyFirst', ppr: '<w:keepNext/><w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/>' })}
${def('SceneTitle', 'Titre de scène', { based: 'Normal', next: 'BodyFirst', ppr: '<w:keepNext/><w:spacing w:before="280" w:after="80" w:line="240" w:lineRule="auto"/>', rpr: `${sans}<w:b/><w:color w:val="555555"/><w:sz w:val="20"/><w:szCs w:val="20"/>` })}
${def('Meta', 'Annotation', { based: 'Normal', ppr: '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="B9B2A2"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F1EFE9"/><w:spacing w:before="60" w:after="60" w:line="260" w:lineRule="auto"/><w:ind w:left="120"/>', rpr: `${sans}<w:sz w:val="18"/><w:szCs w:val="18"/>` })}
${def('Quote', 'Quote', { based: 'Normal', q: true, ppr: `<w:spacing w:before="120" w:after="120"/><w:ind w:left="${twips(12)}"/><w:jc w:val="${jc}"/>` })}
${def('ListItem', 'Élément de liste', { based: 'Normal', ppr: '<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/>' })}
${def('TOCHeading', 'TOC Heading', { based: 'Normal', next: 'Normal', q: true, ppr: '<w:spacing w:before="240" w:after="360"/><w:jc w:val="center"/>', rpr: '<w:b/><w:sz w:val="36"/><w:szCs w:val="36"/>' })}
${def('TOC1', 'toc 1', { based: 'Normal', next: 'Normal', ppr: '<w:spacing w:before="80" w:after="80" w:line="276" w:lineRule="auto"/>' })}
${def('TOC2', 'toc 2', { based: 'Normal', next: 'Normal', ppr: '<w:spacing w:after="40" w:line="276" w:lineRule="auto"/><w:ind w:left="360"/>' })}
${def('Header', 'header', { based: 'Normal', ppr: '<w:jc w:val="right"/><w:spacing w:line="240" w:lineRule="auto"/>', rpr: '<w:i/><w:sz w:val="18"/><w:szCs w:val="18"/>' })}
${def('Footer', 'footer', { based: 'Normal', ppr: '<w:jc w:val="center"/><w:spacing w:line="240" w:lineRule="auto"/>', rpr: '<w:sz w:val="20"/><w:szCs w:val="20"/>' })}
</w:styles>`
}

function headerXml(book: Book, rawOptions: ExportOptions): string {
  const { style, content } = effectiveOptions(rawOptions)
  const parts: string[] = []
  if (content.watermark) {
    parts.push(
      paragraph(
        'Header',
        runXml({ text: EXPORT_WORDS.draft, bold: true }, '<w:color w:val="C0392B"/>'),
        '<w:jc w:val="center"/>'
      )
    )
  }
  const text =
    style.runningHeader === 'title'
      ? book.title
      : style.runningHeader === 'author-title'
        ? [book.author.trim(), book.title].filter(Boolean).join(' — ')
        : ''
  if (text) parts.push(textParagraph('Header', text))
  if (parts.length === 0) parts.push(paragraph('Header', ''))
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr ${NS}>${parts.join('')}</w:hdr>`
}

function footerXml(rawOptions: ExportOptions): string {
  const { style } = effectiveOptions(rawOptions)
  const field = style.pageNumbers
    ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>'
    : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${NS}>${paragraph('Footer', field)}</w:ftr>`
}

function emptyHeaderFooter(tag: 'hdr' | 'ftr'): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:${tag} ${NS}><w:p/></w:${tag}>`
}

function coreXml(book: Book): string {
  const stamp = new Date().toISOString().replace(/\.\d+Z$/u, 'Z')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(book.title)}</dc:title><dc:creator>${xml(book.author)}</dc:creator><dc:language>${xml(book.language)}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`
}

/** Écrit le document dans `zip`. */
export function writeDocx(
  zip: ZipWriter,
  book: Book,
  options: ExportOptions,
  cover: CoverImage | null
): void {
  const withCover = effectiveOptions(options).content.cover && cover !== null
  const hasFront = withCover || effectiveOptions(options).content.titlePage
  const mediaType =
    cover?.ext === 'png'
      ? '<Default Extension="png" ContentType="image/png"/>'
      : '<Default Extension="jpg" ContentType="image/jpeg"/>'
  zip.addFile(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${withCover ? mediaType : ''}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>${
      hasFront
        ? '<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
        : ''
    }<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`
  )
  zip.addFile(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`
  )
  const rel = (id: string, type: string, target: string): string =>
    `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
  zip.addFile(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rIdStyles', 'styles', 'styles.xml')}${rel('rIdHeader', 'header', 'header1.xml')}${rel('rIdFooter', 'footer', 'footer1.xml')}${
      hasFront
        ? rel('rIdHeaderFront', 'header', 'header2.xml') +
          rel('rIdFooterFront', 'footer', 'footer2.xml')
        : ''
    }${withCover && cover ? rel('rIdCover', 'image', `media/cover.${cover.ext}`) : ''}</Relationships>`
  )
  zip.addFile('word/document.xml', documentXml(book, options, withCover ? cover : null))
  zip.addFile('word/styles.xml', stylesXml(options))
  zip.addFile('word/header1.xml', headerXml(book, options))
  zip.addFile('word/footer1.xml', footerXml(options))
  if (hasFront) {
    zip.addFile('word/header2.xml', emptyHeaderFooter('hdr'))
    zip.addFile('word/footer2.xml', emptyHeaderFooter('ftr'))
  }
  if (withCover && cover) zip.addFile(`word/media/cover.${cover.ext}`, cover.data, { store: true })
  zip.addFile('docProps/core.xml', coreXml(book))
}
