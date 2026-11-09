import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { parseCsvExport, parseDeadline, parseTextScope } from '@shared/stats-validation'

const code = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (e) {
    return e instanceof AppError ? e.code : 'autre'
  }
  return undefined
}

describe('validation des statistiques', () => {
  it('date limite : un vrai jour, ou rien', () => {
    expect(parseDeadline('2026-12-31')).toBe('2026-12-31')
    expect(parseDeadline(null)).toBeNull()
    expect(parseDeadline('')).toBeNull()
    expect(code(() => parseDeadline('2026-02-30'))).toBe('invalid-input')
    expect(code(() => parseDeadline('demain'))).toBe('invalid-input')
    expect(code(() => parseDeadline(42))).toBe('invalid-input')
  })

  it('périmètre du texte', () => {
    expect(parseTextScope({ kind: 'project' })).toEqual({ kind: 'project' })
    expect(parseTextScope({ kind: 'node', id: 3 })).toEqual({ kind: 'node', id: 3 })
    expect(code(() => parseTextScope({ kind: 'node', id: -1 }))).toBe('invalid-input')
    expect(code(() => parseTextScope({ kind: 'autre' }))).toBe('invalid-input')
    expect(code(() => parseTextScope(null))).toBe('invalid-input')
  })

  it('export CSV : nom simple en .csv, contenu texte borné', () => {
    expect(parseCsvExport({ fileName: 'journal', content: 'a;b' })).toEqual({
      fileName: 'journal.csv',
      content: 'a;b'
    })
    expect(parseCsvExport({ fileName: '../../etc/passwd.csv', content: '' }).fileName).toBe(
      '.._.._etc_passwd.csv'
    )
    expect(parseCsvExport({ fileName: '', content: '' }).fileName).toBe('statistiques.csv')
    expect(code(() => parseCsvExport({ fileName: 'x.csv', content: 12 }))).toBe('invalid-input')
    expect(code(() => parseCsvExport({ fileName: 'x.csv', content: 'a'.repeat(20_000_001) }))).toBe(
      'invalid-input'
    )
  })
})
