import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/** Fichier dont la présence prouve qu'un dossier est bien une copie de Grammalecte. */
const MARKER = join('fr', 'gc_engine.js')
const MAX_LEVELS = 6

export interface VendorDirOptions {
  /** Dossier du code exécuté (`__dirname`) : on remonte l'arborescence à partir de lui. */
  startDir: string
  /** Application empaquetée : Grammalecte est alors dans les ressources de l'application. */
  resourcesPath?: string | undefined
  isPackaged: boolean
}

/**
 * Trouve le dossier de Grammalecte.
 * - empaqueté : `<ressources>/grammalecte` ;
 * - développement : `vendor/grammalecte` en remontant depuis le code (le dossier de travail ou
 *   le chemin de l'application varient selon la façon de lancer Electron).
 * Si rien n'est trouvé, renvoie le premier candidat : le chargement échouera avec un message clair.
 */
export function resolveGrammarVendorDir(options: VendorDirOptions): string {
  const candidates: string[] = []
  if (options.isPackaged && options.resourcesPath) {
    candidates.push(join(options.resourcesPath, 'grammalecte'))
  }
  let dir = resolve(options.startDir)
  for (let level = 0; level < MAX_LEVELS; level++) {
    candidates.push(join(dir, 'vendor', 'grammalecte'))
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return candidates.find((c) => existsSync(join(c, MARKER))) ?? candidates[0]!
}
