import { countWords } from '@shared/prosemirror-text'
import { effectiveOptions, type ExportOptions } from '@shared/export'
import type { NodeKind } from '@shared/project'
import { frenchizeSegments } from './typography'

/**
 * Modèle intermédiaire de l'export : le plan et les scènes lus dans la base, filtrés selon le
 * périmètre, mis à plat dans l'ordre de lecture. Chaque format (TXT, HTML, DOCX, EPUB…) ne fait
 * que dessiner ce modèle : la sélection, la numérotation et la typographie sont faites ICI, une
 * seule fois, pour que tous les formats disent la même chose.
 */

export interface SourceNode {
  id: number
  parentId: number | null
  kind: NodeKind
  position: number
  title: string
  synopsis: string
  notes: string
  statusId: number | null
  contentJson: string
}

export interface ExportSource {
  meta: { title: string; author: string; genre: string; language: string; synopsis: string }
  statuses: { id: number; name: string }[]
  /** Éléments hors corbeille. */
  nodes: SourceNode[]
}

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** Saut de ligne (le texte est alors vide). */
  br?: boolean
}

export type Block =
  | { t: 'p'; runs: Run[] }
  | { t: 'h'; level: 1 | 2 | 3; runs: Run[] }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'list'; ordered: boolean; items: Block[][] }
  /** Séparateur de scène écrit dans le texte (« * * * »). */
  | { t: 'break' }

export interface BookScene {
  id: number
  /** Numéro d'ordre dans l'export (1, 2…), pour les numéros de scène du brouillon. */
  number: number
  title: string
  status: string | null
  synopsis: string
  notes: string
  blocks: Block[]
  words: number
}

export type BookItem =
  | {
      type: 'heading'
      /** 1 = niveau le plus haut (partie, ou chapitre quand il n'y a pas de parties). */
      level: 1 | 2
      kind: 'part' | 'chapter'
      id: number
      /** Titre affiché, numérotation comprise (« Chapitre 3 — La forêt »). */
      text: string
      /** Titre sans numéro. */
      title: string
      number: number | null
      synopsis: string
      notes: string
      status: string | null
    }
  | { type: 'scene'; scene: BookScene }

export interface Book {
  title: string
  author: string
  genre: string
  language: string
  items: BookItem[]
  words: number
  scenes: number
  /** Vrai si l'aperçu a été tronqué. */
  truncated: boolean
}

// ───────────────────────── Lecture du JSON ProseMirror ─────────────────────────

interface PmMark {
  type?: unknown
}
interface PmNode {
  type?: unknown
  text?: unknown
  content?: unknown
  marks?: unknown
  attrs?: unknown
}

function inlineRuns(node: PmNode, out: Run[]): void {
  if (node.type === 'hardBreak') {
    out.push({ text: '', br: true })
    return
  }
  if (typeof node.text === 'string') {
    const run: Run = { text: node.text }
    if (Array.isArray(node.marks)) {
      for (const mark of node.marks as PmMark[]) {
        if (mark.type === 'bold') run.bold = true
        else if (mark.type === 'italic') run.italic = true
        else if (mark.type === 'underline') run.underline = true
      }
    }
    if (run.text.length > 0) out.push(run)
    return
  }
  for (const child of Array.isArray(node.content) ? (node.content as PmNode[]) : []) {
    if (typeof child === 'object' && child !== null) inlineRuns(child, out)
  }
}

function sameMarks(a: Run, b: Run): boolean {
  return (
    !a.br &&
    !b.br &&
    !a.bold === !b.bold &&
    !a.italic === !b.italic &&
    !a.underline === !b.underline
  )
}

/** Fusionne les segments voisins de même mise en forme (le texte d'un lien `@` coupe parfois un segment). */
function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const run of runs) {
    const last = out[out.length - 1]
    if (last && sameMarks(last, run)) last.text += run.text
    else out.push({ ...run })
  }
  return out
}

function hasText(runs: Run[]): boolean {
  return runs.some((r) => r.br || r.text.trim().length > 0)
}

function blocksOf(node: unknown, french: boolean): Block[] {
  if (typeof node !== 'object' || node === null) return []
  const n = node as PmNode
  const children = Array.isArray(n.content) ? (n.content as unknown[]) : []
  switch (n.type) {
    case 'paragraph':
    case 'heading': {
      const raw: Run[] = []
      inlineRuns(n, raw)
      let runs = mergeRuns(raw)
      if (french) {
        // Les sauts de ligne coupent le paragraphe en segments pour la typographie.
        const texts = frenchizeSegments(runs.map((r) => r.text))
        runs = runs.map((r, i) => ({ ...r, text: texts[i] ?? r.text }))
      }
      if (n.type === 'heading') {
        const level = (n.attrs as { level?: unknown } | undefined)?.level
        return [{ t: 'h', level: level === 2 ? 2 : level === 3 ? 3 : 1, runs }]
      }
      // Un paragraphe vide (ligne blanche de l'auteur) n'est pas exporté : l'espace entre
      // paragraphes vient de la mise en forme.
      return hasText(runs) ? [{ t: 'p', runs }] : []
    }
    case 'sceneBreak':
      return [{ t: 'break' }]
    case 'blockquote':
      return [{ t: 'quote', blocks: children.flatMap((c) => blocksOf(c, french)) }]
    case 'bulletList':
    case 'orderedList': {
      const items = children
        .map((item) =>
          Array.isArray((item as PmNode).content)
            ? ((item as PmNode).content as unknown[]).flatMap((c) => blocksOf(c, french))
            : []
        )
        .filter((blocks) => blocks.length > 0)
      return items.length > 0 ? [{ t: 'list', ordered: n.type === 'orderedList', items }] : []
    }
    case 'doc':
      return children.flatMap((c) => blocksOf(c, french))
    default:
      // Type inconnu (futur) : son texte est conservé plutôt que perdu.
      return children.flatMap((c) => blocksOf(c, french))
  }
}

/** Blocs d'un document ProseMirror (JSON) ; vide si le JSON est invalide ou le texte vide. */
export function parseBlocks(contentJson: string, french: boolean): Block[] {
  if (contentJson === '') return []
  try {
    return blocksOf(JSON.parse(contentJson), french)
  } catch {
    return []
  }
}

/** Texte brut des segments d'un paragraphe. */
export function runsText(runs: readonly Run[]): string {
  return runs.map((r) => (r.br ? '\n' : r.text)).join('')
}

function blocksText(blocks: readonly Block[]): string {
  return blocks
    .map((b) => {
      switch (b.t) {
        case 'p':
        case 'h':
          return runsText(b.runs)
        case 'quote':
          return blocksText(b.blocks)
        case 'list':
          return b.items.map(blocksText).join('\n')
        case 'break':
          return ''
      }
    })
    .join('\n')
}

// ───────────────────────── Construction du livre ─────────────────────────

/** Titres qui ne sont pas des chapitres numérotés (sans tenir compte des accents ni de la casse). */
const UNNUMBERED_TITLE =
  /^(?:prologue|epilogue|avant-propos|preface|postface|dedicace|remerciements|interlude|annexes?)(?![\p{L}])/iu

export type ChapterTitleKind =
  { type: 'unnumbered' } | { type: 'numbered'; number: number } | { type: 'plain' }

/** Un titre est soit « hors numérotation » (Prologue…), soit déjà « Chapitre N », soit un titre ordinaire. */
export function classifyChapterTitle(title: string): ChapterTitleKind {
  const clean = title.trim()
  const folded = clean.normalize('NFD').replace(/\p{M}/gu, '')
  if (UNNUMBERED_TITLE.test(folded)) return { type: 'unnumbered' }
  const match = /^chapitre\s*(\d{1,5})(?!\d)/iu.exec(folded)
  if (match) return { type: 'numbered', number: Number(match[1]) }
  return { type: 'plain' }
}

/** Titre affiché d'un chapitre selon le style choisi (« Chapitre 3 », « Chapitre 3 — Titre », « Titre »). */
export function chapterHeadingText(
  style: 'title' | 'number' | 'number-title',
  number: number,
  title: string,
  words: { chapter: string; untitled: string }
): string {
  const label = `${words.chapter} ${number}`
  // « Chapitre 3 » est le titre par défaut d'un chapitre : ne pas l'écrire deux fois.
  const clean = /^chapitre\s*\d+$/iu.test(title.trim()) ? '' : title.trim()
  if (style === 'number') return label
  if (style === 'number-title') return clean ? `${label} — ${clean}` : label
  return clean || label
}

export interface BookWords {
  chapter: string
  untitled: string
}

/**
 * Construit le livre à exporter. Un élément est retenu si lui-même ou l'un de ses ancêtres est
 * dans le périmètre ; une scène doit en plus avoir le bon statut (le sien, sinon celui de son
 * chapitre, sinon celui de sa partie). Les titres de partie et de chapitre ne sont écrits que
 * s'ils contiennent au moins une scène exportée.
 */
export function buildBook(source: ExportSource, rawOptions: ExportOptions, words: BookWords): Book {
  const options = effectiveOptions(rawOptions)
  const { content, style } = options
  const draft = options.mode === 'draft'
  const french = style.frenchTypography

  const children = new Map<number | null, SourceNode[]>()
  for (const n of source.nodes) {
    const list = children.get(n.parentId) ?? []
    list.push(n)
    children.set(n.parentId, list)
  }
  for (const list of children.values()) list.sort((a, b) => a.position - b.position || a.id - b.id)

  const statusName = new Map(source.statuses.map((s) => [s.id, s.name]))
  const scopeIds = options.scope.kind === 'nodes' ? new Set(options.scope.ids) : null
  const wanted = options.statusIds ? new Set(options.statusIds) : null
  const hasParts = source.nodes.some((n) => n.kind === 'part')

  const items: BookItem[] = []
  let sceneNumber = 0
  let chapterNumber = 0
  let totalWords = 0

  /** Éléments ajoutés par un sous-arbre, avant d'y placer son titre. */
  const visit = (
    node: SourceNode,
    inScope: boolean,
    inheritedStatus: number | null,
    out: BookItem[]
  ): void => {
    const selected = inScope || (scopeIds?.has(node.id) ?? false)
    const status = node.statusId ?? inheritedStatus

    if (node.kind === 'scene') {
      if (!selected) return
      if (wanted && !wanted.has(status ?? 0)) return
      const blocks = parseBlocks(node.contentJson, french)
      const hasExtra =
        draft &&
        ((content.synopsis && node.synopsis.trim() !== '') ||
          (content.notes && node.notes.trim() !== ''))
      if (blocks.length === 0 && !hasExtra) return
      sceneNumber += 1
      const wordCount = countWords(blocksText(blocks))
      totalWords += wordCount
      out.push({
        type: 'scene',
        scene: {
          id: node.id,
          number: sceneNumber,
          title: node.title,
          status: node.statusId !== null ? (statusName.get(node.statusId) ?? null) : null,
          synopsis: node.synopsis,
          notes: node.notes,
          blocks,
          words: wordCount
        }
      })
      return
    }

    const sub: BookItem[] = []
    for (const child of children.get(node.id) ?? []) visit(child, selected, status, sub)
    if (sub.length === 0) return

    const isPart = node.kind === 'part'
    let number: number | null = null
    let text: string
    if (isPart) {
      text = node.title.trim() || words.untitled
    } else {
      const kind = classifyChapterTitle(node.title)
      if (kind.type === 'unnumbered') {
        // « Prologue », « Épilogue »… : jamais numérotés, et ne décalent pas la numérotation.
        text = node.title.trim()
      } else if (kind.type === 'numbered') {
        // Le titre dit déjà « Chapitre 4 » : on le garde tel qu'il est écrit dans le Cartable
        // et la numérotation suit l'auteur.
        chapterNumber = kind.number
        number = kind.number
        text = node.title.trim()
      } else {
        chapterNumber += 1
        number = chapterNumber
        text = chapterHeadingText(style.chapterStyle, number, node.title, words)
      }
    }
    out.push({
      type: 'heading',
      level: isPart || !hasParts ? 1 : 2,
      kind: isPart ? 'part' : 'chapter',
      id: node.id,
      title: node.title,
      number,
      text,
      synopsis: node.synopsis,
      notes: node.notes,
      status: node.statusId !== null ? (statusName.get(node.statusId) ?? null) : null
    })
    out.push(...sub)
  }

  // Périmètre « tout » : tout est dans le périmètre dès la racine.
  const everything = options.scope.kind === 'all'
  for (const root of children.get(null) ?? []) visit(root, everything, null, items)

  return {
    title: source.meta.title,
    author: source.meta.author,
    genre: source.meta.genre,
    language: source.meta.language || 'fr',
    items,
    words: totalWords,
    scenes: sceneNumber,
    truncated: false
  }
}

/** Entrées de la table des matières : les titres de partie et de chapitre. */
export function tocEntries(book: Book): Extract<BookItem, { type: 'heading' }>[] {
  return book.items.filter((i): i is Extract<BookItem, { type: 'heading' }> => i.type === 'heading')
}

/**
 * Début du livre : les `maxScenes` premières scènes et les titres qui les précèdent (aperçu).
 * Les totaux (mots, scènes) restent ceux du livre entier.
 */
export function truncateBook(book: Book, maxScenes: number): Book {
  const items: BookItem[] = []
  let scenes = 0
  for (const item of book.items) {
    if (item.type === 'scene') {
      if (scenes >= maxScenes) break
      scenes += 1
    } else if (scenes >= maxScenes) {
      break
    }
    items.push(item)
  }
  return { ...book, items, truncated: items.length < book.items.length }
}
