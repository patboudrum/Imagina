// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SecretStore, type SecretCipher } from '../../../src/main/ai/secret-store'
import { registerTmpCleanup, tmpDir } from '../data/helpers'

registerTmpCleanup()

/** « Chiffrement » de test : inverse les octets, assez pour vérifier que le clair n'est jamais écrit. */
function cipher(available: boolean): SecretCipher {
  return {
    isAvailable: () => available,
    encrypt: (plain) => Buffer.from(plain, 'utf8').reverse(),
    decrypt: (data) => Buffer.from(data).reverse().toString('utf8')
  }
}

describe('SecretStore', () => {
  it('chiffre la clé sur le disque et la relit au lancement suivant', () => {
    const file = join(tmpDir(), 'ai-key.bin')
    const store = new SecretStore(file, cipher(true))
    expect(store.state()).toEqual({ stored: false, persisted: false, secureStorage: true })
    store.set('sk-or-v1-abcdef')
    expect(readFileSync(file).toString('utf8')).not.toContain('sk-or')
    expect(store.state()).toEqual({ stored: true, persisted: true, secureStorage: true })

    const again = new SecretStore(file, cipher(true))
    expect(again.get()).toBe('sk-or-v1-abcdef')
  })

  it("sans trousseau : en mémoire seulement, rien n'est écrit", () => {
    const file = join(tmpDir(), 'ai-key.bin')
    const store = new SecretStore(file, cipher(false))
    store.set('sk-or-v1-abcdef')
    expect(existsSync(file)).toBe(false)
    expect(store.get()).toBe('sk-or-v1-abcdef')
    expect(store.state()).toEqual({ stored: true, persisted: false, secureStorage: false })
    // Au lancement suivant, la clé est perdue (à ressaisir).
    expect(new SecretStore(file, cipher(false)).get()).toBeNull()
  })

  it('une copie chiffrée plus ancienne ne survit pas à un passage sans trousseau', () => {
    const file = join(tmpDir(), 'ai-key.bin')
    new SecretStore(file, cipher(true)).set('ancienne-cle-1234')
    expect(existsSync(file)).toBe(true)
    new SecretStore(file, cipher(false)).set('nouvelle-cle-1234')
    expect(existsSync(file)).toBe(false)
  })

  it('un fichier illisible équivaut à aucune clé ; supprimer efface tout', () => {
    const file = join(tmpDir(), 'ai-key.bin')
    writeFileSync(file, 'xx')
    const broken: SecretCipher = {
      isAvailable: () => true,
      encrypt: (p) => Buffer.from(p),
      decrypt: () => {
        throw new Error('trousseau différent')
      }
    }
    expect(new SecretStore(file, broken).get()).toBeNull()

    const store = new SecretStore(file, cipher(true))
    store.set('sk-or-v1-abcdef')
    store.clear()
    expect(existsSync(file)).toBe(false)
    expect(store.get()).toBeNull()
    expect(store.state().stored).toBe(false)
  })
})
