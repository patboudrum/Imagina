import { describe, expect, it } from 'vitest'
import { isEmptyDocJson, mergeDocJson, normalizeDocJson } from '@shared/doc-ops'
import { EMPTY_DOC_JSON } from '@shared/project'
import { docToPlainText } from '@shared/prosemirror-text'

const doc = (...texts: string[]): string =>
  JSON.stringify({
    type: 'doc',
    content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }))
  })

describe('opérations sur les documents', () => {
  it('reconnaît un document vide', () => {
    expect(isEmptyDocJson(EMPTY_DOC_JSON)).toBe(true)
    expect(isEmptyDocJson('{"type":"doc"}')).toBe(true)
    expect(isEmptyDocJson('pas du json')).toBe(true)
    expect(isEmptyDocJson(doc('a'))).toBe(false)
    expect(isEmptyDocJson('{"type":"doc","content":[{"type":"sceneBreak"}]}')).toBe(false)
  })

  it('garantit au moins un bloc', () => {
    expect(normalizeDocJson('{"type":"doc"}')).toBe(EMPTY_DOC_JSON)
    expect(normalizeDocJson(doc('a'))).toBe(doc('a'))
  })

  it('fusionne avec un séparateur de scène', () => {
    const merged = JSON.parse(mergeDocJson(doc('un'), doc('deux'))) as {
      content: { type: string }[]
    }
    expect(merged.content.map((b) => b.type)).toEqual(['paragraph', 'sceneBreak', 'paragraph'])
    expect(docToPlainText(JSON.stringify(merged))).toContain('un')
    expect(docToPlainText(JSON.stringify(merged))).toContain('deux')
  })

  it('ignore un côté vide', () => {
    expect(mergeDocJson(doc('un'), EMPTY_DOC_JSON)).toBe(doc('un'))
    expect(mergeDocJson(EMPTY_DOC_JSON, doc('deux'))).toBe(doc('deux'))
    expect(mergeDocJson(EMPTY_DOC_JSON, EMPTY_DOC_JSON)).toBe(EMPTY_DOC_JSON)
  })
})
