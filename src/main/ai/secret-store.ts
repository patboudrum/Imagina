import { existsSync, readFileSync, rmSync } from 'node:fs'
import type { AiKeyState } from '@shared/ai'
import { writeFileAtomic } from '../data/atomic-file'

/** Chiffrement fourni par le système (`safeStorage` d'Electron) ; injecté pour rester testable. */
export interface SecretCipher {
  /** Vrai seulement si le chiffrement s'appuie sur un vrai trousseau (pas sur un mot de passe en dur). */
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(data: Buffer): string
}

/**
 * Clé d'API de l'auteur. Le contenu ne quitte jamais le processus principal : l'interface ne reçoit
 * que `AiKeyState`. Chiffrée dans un fichier du dossier utilisateur quand le trousseau le permet ;
 * sinon gardée en mémoire pour la session seulement (jamais en clair sur le disque).
 */
export class SecretStore {
  private memory: string | null = null
  private loaded = false

  constructor(
    private readonly file: string,
    private readonly cipher: SecretCipher
  ) {}

  private load(): void {
    if (this.loaded) return
    this.loaded = true
    if (this.memory !== null || !this.cipher.isAvailable() || !existsSync(this.file)) return
    try {
      this.memory = this.cipher.decrypt(readFileSync(this.file))
    } catch {
      // Fichier illisible (trousseau changé, fichier abîmé) : comme s'il n'y avait pas de clé.
      this.memory = null
    }
  }

  state(): AiKeyState {
    this.load()
    const secureStorage = this.cipher.isAvailable()
    return {
      stored: this.memory !== null,
      persisted: secureStorage && this.memory !== null && existsSync(this.file),
      secureStorage
    }
  }

  get(): string | null {
    this.load()
    return this.memory
  }

  set(key: string): void {
    this.load()
    this.memory = key
    if (this.cipher.isAvailable()) {
      writeFileAtomic(this.file, this.cipher.encrypt(key))
    } else {
      // Pas de trousseau : aucune écriture ; une ancienne copie chiffrée ne doit pas survivre.
      rmSync(this.file, { force: true })
    }
  }

  clear(): void {
    this.loaded = true
    this.memory = null
    rmSync(this.file, { force: true })
  }
}
