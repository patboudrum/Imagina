import { ProjectSession } from '../../../src/main/data/project-session'
import { SAMPLE_PROJECT, tmpDir } from '../data/helpers'

type Mark = 'bold' | 'italic' | 'underline'

export function text(value: string, ...marks: Mark[]): Record<string, unknown> {
  return marks.length > 0
    ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
    : { type: 'text', text: value }
}

export const para = (...content: Record<string, unknown>[]): Record<string, unknown> => ({
  type: 'paragraph',
  content
})

export const doc = (...blocks: Record<string, unknown>[]): string =>
  JSON.stringify({ type: 'doc', content: blocks })

export interface Fixture {
  session: ProjectSession
  ids: {
    part: number
    ch1: number
    ch2: number
    ch3: number
    s1: number
    s2: number
    s3: number
    s4: number
  }
  statusDone: number
  statusDraft: number
}

/**
 * Livre I › « La forêt » (2 scènes), « Le retour » (1 scène « Terminé »), « Vide » (scène vide).
 * Les textes couvrent : gras, italique, souligné, intertitre, liste, citation, séparateur, saut de ligne.
 */
export function makeFixture(): Fixture {
  const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
  const statuses = session.getStatuses()
  const statusDraft = statuses[0]!.id
  const statusDone = statuses[statuses.length - 1]!.id
  const part = session.createNode({ kind: 'part', parentId: null, title: 'Livre I' }).id
  const ch1 = session.createNode({ kind: 'chapter', parentId: part, title: 'La forêt' }).id
  const ch2 = session.createNode({ kind: 'chapter', parentId: part, title: 'Le retour' }).id
  const ch3 = session.createNode({ kind: 'chapter', parentId: part, title: 'Vide' }).id
  const s1 = session.createNode({ kind: 'scene', parentId: ch1, title: 'Arrivée' }).id
  const s2 = session.createNode({ kind: 'scene', parentId: ch1, title: 'Nuit' }).id
  const s3 = session.createNode({ kind: 'scene', parentId: ch2, title: 'Retour' }).id
  const s4 = session.createNode({ kind: 'scene', parentId: ch3, title: 'Rien' }).id

  session.saveContent(
    s1,
    doc(
      { type: 'heading', attrs: { level: 1 }, content: [text('Intertitre')] },
      para(
        text('Elle '),
        text('avança', 'bold'),
        text(' dans la '),
        text('forêt', 'italic', 'underline'),
        text(' : « Qui va là ? »')
      ),
      para(text('Ligne un'), { type: 'hardBreak' }, text('ligne deux & <balise>')),
      { type: 'blockquote', content: [para(text('Citation *non* markdown'))] },
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [para(text('un'))] },
          { type: 'listItem', content: [para(text('deux'))] }
        ]
      },
      { type: 'sceneBreak' },
      para(text('Après la rupture.'))
    )
  )
  session.saveContent(s2, doc(para(text('Il faisait nuit... "Vraiment" ?'))))
  session.saveContent(s3, doc(para(text('Il revint chez lui.')), para(), para(text('Fin.'))))
  session.updateNodeMeta(s1, {
    synopsis: 'Elle entre dans la forêt.',
    notes: 'Penser à la brume.',
    statusId: statusDraft
  })
  session.updateNodeMeta(s3, { statusId: statusDone })
  session.saveContent(s4, doc(para()))
  return { session, ids: { part, ch1, ch2, ch3, s1, s2, s3, s4 }, statusDone, statusDraft }
}
