import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Écriture atomique : écrit dans un fichier temporaire, force l'écriture sur disque (fsync),
 * puis renomme. Le fichier cible contient toujours soit l'ancienne, soit la nouvelle version.
 */
export function writeFileAtomic(filePath: string, content: string | Buffer): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.tmp`
  const fd = openSync(tmp, 'w')
  try {
    if (typeof content === 'string') {
      writeSync(fd, content, 0, 'utf8')
    } else {
      // Un tampon peut être écrit en plusieurs fois : on boucle jusqu'à la fin.
      let written = 0
      while (written < content.length) written += writeSync(fd, content, written)
    }
    fsyncSync(fd)
  } catch (error) {
    closeSync(fd)
    rmSync(tmp, { force: true })
    throw error
  }
  closeSync(fd)
  try {
    renameSync(tmp, filePath)
  } catch (error) {
    rmSync(tmp, { force: true })
    throw error
  }
}
