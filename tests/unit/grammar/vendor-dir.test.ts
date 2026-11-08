// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveGrammarVendorDir } from '../../../src/main/grammar/vendor-dir'
import { registerTmpCleanup, tmpDir } from '../data/helpers'

registerTmpCleanup()

function fakeGrammalecte(dir: string): void {
  mkdirSync(join(dir, 'fr'), { recursive: true })
  writeFileSync(join(dir, 'fr', 'gc_engine.js'), '')
}

describe('resolveGrammarVendorDir', () => {
  it('remonte depuis le code jusqu’à vendor/grammalecte (out/main, out/main/chunks…)', () => {
    const root = tmpDir()
    fakeGrammalecte(join(root, 'vendor', 'grammalecte'))
    const start = join(root, 'out', 'main', 'chunks')
    mkdirSync(start, { recursive: true })
    expect(resolveGrammarVendorDir({ startDir: start, isPackaged: false })).toBe(
      join(root, 'vendor', 'grammalecte')
    )
    expect(
      resolveGrammarVendorDir({ startDir: join(root, 'out', 'main'), isPackaged: false })
    ).toBe(join(root, 'vendor', 'grammalecte'))
  })

  it('application empaquetée : utilise les ressources', () => {
    const resources = tmpDir()
    fakeGrammalecte(join(resources, 'grammalecte'))
    expect(
      resolveGrammarVendorDir({
        startDir: join(resources, 'app.asar', 'out', 'main'),
        resourcesPath: resources,
        isPackaged: true
      })
    ).toBe(join(resources, 'grammalecte'))
  })

  it('ignore un dossier vendor incomplet', () => {
    const root = tmpDir()
    mkdirSync(join(root, 'vendor', 'grammalecte'), { recursive: true }) // sans gc_engine.js
    fakeGrammalecte(join(root, 'sub', 'vendor', 'grammalecte'))
    const start = join(root, 'sub', 'out')
    mkdirSync(start, { recursive: true })
    expect(resolveGrammarVendorDir({ startDir: start, isPackaged: false })).toBe(
      join(root, 'sub', 'vendor', 'grammalecte')
    )
  })

  it('renvoie un chemin plausible quand rien n’est trouvé (l’échec sera explicite au chargement)', () => {
    const root = tmpDir()
    const result = resolveGrammarVendorDir({ startDir: root, isPackaged: false })
    expect(result).toBe(join(root, 'vendor', 'grammalecte'))
  })
})
