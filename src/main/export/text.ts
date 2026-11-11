import { SEPARATOR_TEXT, effectiveOptions, type ExportOptions } from '@shared/export'
import { EXPORT_WORDS, sceneLabel } from './labels'
import { runsText, tocEntries, type Block, type Book, type BookScene, type Run } from './model'

/** Formats « texte » : TXT brut et Markdown. Pas de mise en page ; le contenu à inclure est respecté. */

// ───────────────────────── TXT ─────────────────────────

function blockToText(block: Block, indent = ''): string[] {
  switch (block.t) {
    case 'p':
      return [indent + runsText(block.runs)]
    case 'h':
      return [indent + runsText(block.runs).toUpperCase()]
    case 'quote':
      return block.blocks.flatMap((b) => blockToText(b, `${indent}> `))
    case 'list':
      return block.items.flatMap((item, i) => {
        const bullet = block.ordered ? `${i + 1}. ` : '- '
        return item.flatMap((b, j) =>
          blockToText(b, j === 0 ? `${indent}${bullet}` : `${indent}${' '.repeat(bullet.length)}`)
        )
      })
    case 'break':
      return [SEPARATOR_TEXT.asterisks]
  }
}

function paragraphs(blocks: readonly Block[], indent = ''): string {
  return blocks.map((b) => blockToText(b, indent).join('\n')).join('\n\n')
}

function underline(text: string, char: string): string {
  return `${text}\n${char.repeat(Math.min(Math.max(Array.from(text).length, 3), 80))}`
}

function extrasText(scene: BookScene, options: ExportOptions): string[] {
  const { content } = options
  const out: string[] = []
  if (content.status && scene.status) out.push(`[${EXPORT_WORDS.status} : ${scene.status}]`)
  if (content.synopsis && scene.synopsis.trim()) {
    out.push(`[${EXPORT_WORDS.synopsis}] ${scene.synopsis.trim()}`)
  }
  if (content.notes && scene.notes.trim()) {
    out.push(`[${EXPORT_WORDS.notes}] ${scene.notes.trim()}`)
  }
  return out
}

export function renderText(book: Book, rawOptions: ExportOptions): string {
  const options = effectiveOptions(rawOptions)
  const { content, style } = options
  const sep = SEPARATOR_TEXT[style.sceneSeparator]
  const out: string[] = []

  if (content.watermark) out.push(`*** ${EXPORT_WORDS.draft} ***`)
  if (content.titlePage) {
    out.push(book.title.toUpperCase())
    if (book.author) out.push(`${EXPORT_WORDS.by} ${book.author}`)
  }
  if (content.toc) {
    const lines = tocEntries(book).map((h) => `${h.level === 2 ? '  ' : ''}${h.text}`)
    if (lines.length > 0) out.push([underline(EXPORT_WORDS.toc, '-'), ...lines].join('\n'))
  }

  let previousWasScene = false
  for (const item of book.items) {
    if (item.type === 'heading') {
      out.push(underline(item.text, item.level === 1 ? '=' : '-'))
      previousWasScene = false
      continue
    }
    if (previousWasScene) out.push(sep)
    previousWasScene = true
    const label = sceneLabel(
      item.scene.number,
      item.scene.title,
      content.sceneNumbers,
      content.sceneTitles
    )
    if (label) out.push(`[${label}]`)
    const extras = extrasText(item.scene, options)
    if (extras.length > 0) out.push(extras.join('\n'))
    if (item.scene.blocks.length > 0) out.push(paragraphs(item.scene.blocks))
  }
  return `${out.join('\n\n')}\n`
}

// ───────────────────────── Markdown ─────────────────────────

function escapeMd(text: string): string {
  return text.replace(/[\\`*_[\]<>]/gu, '\\$&')
}

function runToMd(run: Run): string {
  if (run.br) return '  \n'
  const text = escapeMd(run.text)
  // Les espaces en bordure sortent des marques (« ** mot** » n'est pas du gras en Markdown).
  const match = /^(\s*)([\s\S]*?)(\s*)$/u.exec(text) ?? ['', '', text, '']
  const [, lead = '', core = '', trail = ''] = match
  if (core === '') return text
  let out = core
  if (run.underline) out = `<u>${out}</u>`
  if (run.italic) out = `*${out}*`
  if (run.bold) out = `**${out}**`
  return `${lead}${out}${trail}`
}

function inlineMd(runs: readonly Run[]): string {
  return runs.map(runToMd).join('')
}

/** Empêche un paragraphe de se lire comme un titre, une liste ou une citation. */
function guardLineStart(text: string): string {
  return text.replace(/^(\s*)([#>+-]|\d+[.)])(?=\s|$)/u, '$1\\$2')
}

function blockToMd(block: Block, headingBase: number, indent = ''): string[] {
  switch (block.t) {
    case 'p':
      return [indent + guardLineStart(inlineMd(block.runs))]
    case 'h':
      return [`${'#'.repeat(Math.min(6, headingBase + block.level))} ${inlineMd(block.runs)}`]
    case 'quote':
      return block.blocks.flatMap((b) => blockToMd(b, headingBase, `${indent}> `))
    case 'list':
      return block.items.map((item, i) => {
        const bullet = block.ordered ? `${i + 1}. ` : '- '
        const text = item
          .flatMap((b) => blockToMd(b, headingBase))
          .join(`\n${indent}${' '.repeat(bullet.length)}`)
        return `${indent}${bullet}${text}`
      })
    case 'break':
      return ['* * *']
  }
}

const MD_SEPARATOR = { asterisks: '* * *', blank: '&nbsp;', rule: '---', ornament: '❦' } as const

export function renderMarkdown(book: Book, rawOptions: ExportOptions): string {
  const options = effectiveOptions(rawOptions)
  const { content, style } = options
  const out: string[] = []
  const hasParts = book.items.some((i) => i.type === 'heading' && i.kind === 'part')
  // Le titre du livre est en `#` ; parties et chapitres dessous ; les intertitres du texte encore dessous.
  const headingBase = hasParts ? 3 : 2

  if (content.watermark) out.push(`**${EXPORT_WORDS.draft}**`)
  if (content.titlePage) {
    out.push(`# ${escapeMd(book.title)}`)
    if (book.author) out.push(`*${EXPORT_WORDS.by} ${escapeMd(book.author)}*`)
  }
  if (content.toc) {
    const lines = tocEntries(book).map((h) => `${h.level === 2 ? '  ' : ''}- ${escapeMd(h.text)}`)
    if (lines.length > 0) out.push(`## ${EXPORT_WORDS.toc}\n\n${lines.join('\n')}`)
  }

  let previousWasScene = false
  for (const item of book.items) {
    if (item.type === 'heading') {
      const marks = '#'.repeat(item.level + 1)
      out.push(`${marks} ${escapeMd(item.text)}`)
      previousWasScene = false
      continue
    }
    if (previousWasScene) out.push(MD_SEPARATOR[style.sceneSeparator])
    previousWasScene = true
    const label = sceneLabel(
      item.scene.number,
      item.scene.title,
      content.sceneNumbers,
      content.sceneTitles
    )
    if (label) out.push(`${'#'.repeat(headingBase)} ${escapeMd(label)}`)
    const extras: string[] = []
    if (content.status && item.scene.status) {
      extras.push(`> **${EXPORT_WORDS.status}** : ${escapeMd(item.scene.status)}`)
    }
    if (content.synopsis && item.scene.synopsis.trim()) {
      extras.push(
        `> **${EXPORT_WORDS.synopsis}** : ${escapeMd(item.scene.synopsis.trim()).replace(/\n/gu, '\n> ')}`
      )
    }
    if (content.notes && item.scene.notes.trim()) {
      extras.push(
        `> **${EXPORT_WORDS.notes}** : ${escapeMd(item.scene.notes.trim()).replace(/\n/gu, '\n> ')}`
      )
    }
    if (extras.length > 0) out.push(extras.join('\n>\n'))
    for (const block of item.scene.blocks) out.push(blockToMd(block, headingBase).join('\n'))
  }
  return `${out.join('\n\n')}\n`
}
