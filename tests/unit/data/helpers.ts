import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import type { NewProjectInput } from '@shared/project'

const dirs: string[] = []

/** Dossier temporaire supprimé automatiquement après chaque test. */
export function tmpDir(prefix = 'imagina-test-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

export function registerTmpCleanup(): void {
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })
}

export const SAMPLE_PROJECT: NewProjectInput = {
  title: 'Les Brumes d’Aval',
  author: 'A. Test',
  genre: 'Fantasy',
  kind: 'novel',
  synopsis: 'Un roman de test.',
  wordGoal: 80000
}

export function docOf(...paragraphs: string[]): string {
  return JSON.stringify({
    type: 'doc',
    content: paragraphs.map((text) =>
      text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }
    )
  })
}
