// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isSameFile } from '../../../src/main/export-pdf-guard'
import { registerTmpCleanup, tmpDir } from '../data/helpers'

registerTmpCleanup()

/** Document d'export dans un dossier au nom assez long pour avoir un nom court sous Windows. */
function makeDocument(): { file: string; other: string } {
  const dir = join(tmpDir('imagina-pdf-garde-avec-un-nom-long-'), 'sous-dossier-au-nom-long')
  mkdirSync(dir)
  const file = join(dir, 'document-export-nom-long.html')
  const other = join(dir, 'autre-document-nom-long.html')
  writeFileSync(file, '<p>Texte</p>', 'utf8')
  writeFileSync(other, '<p>Autre</p>', 'utf8')
  return { file, other }
}

/** Nom court « 8.3 » d'un fichier (Windows seulement) ; le chemin tel quel si le volume n'en a pas. */
function shortPathOf(file: string): string {
  // Le chemin passe par l'environnement : aucun guillemet ni caractère spécial à échapper.
  const script = `(New-Object -ComObject Scripting.FileSystemObject).GetFile($env:IMAGINA_TEST_FILE).ShortPath`
  return execFileSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, IMAGINA_TEST_FILE: file }
  }).trim()
}

describe('export PDF : seule la page du document est autorisée', () => {
  it('accepte l’adresse du document', () => {
    const { file } = makeDocument()
    expect(isSameFile(pathToFileURL(file).href, file)).toBe(true)
  })

  it('accepte la même adresse écrite autrement (segment « .. »)', () => {
    const { file } = makeDocument()
    const detour = join(
      file,
      '..',
      '..',
      'sous-dossier-au-nom-long',
      'document-export-nom-long.html'
    )
    expect(isSameFile(pathToFileURL(detour).href, file)).toBe(true)
  })

  it('refuse un autre fichier, même voisin', () => {
    const { file, other } = makeDocument()
    expect(isSameFile(pathToFileURL(other).href, file)).toBe(false)
  })

  it('refuse le réseau, les données, le vide et une adresse invalide', () => {
    const { file } = makeDocument()
    for (const url of [
      'https://exemple.org/',
      'http://127.0.0.1/',
      'data:text/css,a{}',
      '',
      'file://'
    ]) {
      expect(isSameFile(url, file)).toBe(false)
    }
  })

  it('refuse un fichier absent', () => {
    const { file } = makeDocument()
    const missing = join(file, '..', 'absent.html')
    expect(isSameFile(pathToFileURL(missing).href, file)).toBe(false)
  })

  it.skipIf(process.platform !== 'win32')('Windows : la casse du chemin ne change rien', () => {
    const { file } = makeDocument()
    expect(isSameFile(pathToFileURL(file.toLowerCase()).href, file)).toBe(true)
    expect(isSameFile(pathToFileURL(file.toUpperCase()).href, file)).toBe(true)
  })

  // Régression : sur un serveur Windows, le dossier temporaire est en nom court
  // (C:\Users\RUNNER~1\…) et Chromium demande la page par son nom long ; une comparaison de
  // chaînes bloquait le document (ERR_BLOCKED_BY_CLIENT) et l'export PDF ne se terminait jamais.
  it.skipIf(process.platform !== 'win32')(
    'Windows : un nom court 8.3 désigne le même fichier',
    (context) => {
      const { file } = makeDocument()
      const short = shortPathOf(file)
      if (short.toLowerCase() === file.toLowerCase()) {
        context.skip() // volume sans génération de noms courts : rien à vérifier ici
        return
      }
      expect(isSameFile(pathToFileURL(short).href, file)).toBe(true)
      expect(isSameFile(pathToFileURL(file).href, short)).toBe(true)
    }
  )
})
