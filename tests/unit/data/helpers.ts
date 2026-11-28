import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, vi, type MockInstance } from 'vitest'
import type { NewProjectInput } from '@shared/project'
import { ProjectSession } from '../../../src/main/data/project-session'

const dirs: string[] = []
const sessions: ProjectSession[] = []
const spies: MockInstance[] = []

/** Dossier temporaire supprimé automatiquement après chaque test. */
export function tmpDir(prefix = 'imagina-test-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

/**
 * Nettoyage automatique après chaque test : ferme toute session de projet restée ouverte
 * (Windows interdit de supprimer un fichier SQLite ouvert), puis supprime les dossiers temporaires.
 */
export function registerTmpCleanup(): void {
  beforeEach(() => {
    const create = ProjectSession.create.bind(ProjectSession)
    const open = ProjectSession.open.bind(ProjectSession)
    spies.push(
      vi.spyOn(ProjectSession, 'create').mockImplementation((...args) => {
        const session = create(...args)
        sessions.push(session)
        return session
      }),
      vi.spyOn(ProjectSession, 'open').mockImplementation((...args) => {
        const session = open(...args)
        sessions.push(session)
        return session
      })
    )
  })

  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore()
    for (const session of sessions.splice(0)) {
      try {
        session.close()
      } catch {
        /* déjà fermée ou base inutilisable : le nettoyage continue */
      }
    }
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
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
