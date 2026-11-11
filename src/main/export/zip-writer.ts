import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { AppError } from '@shared/errors'

/**
 * Écrivain ZIP minimal (stocké ou « deflate »), sans dépendance : DOCX, EPUB et archive du projet.
 * Les entrées sont écrites au fur et à mesure (la mémoire n'a jamais à contenir toute l'archive) ;
 * le répertoire central est écrit à la fin. Pas de ZIP64 : au-delà de 4 Gio ou 65 535 fichiers,
 * l'écriture est refusée plutôt que de produire une archive illisible.
 */

const LOCAL_SIGNATURE = 0x04034b50
const CENTRAL_SIGNATURE = 0x02014b50
const EOCD_SIGNATURE = 0x06054b50
const MAX_32 = 0xffffffff
const MAX_ENTRIES = 0xffff

interface CentralEntry {
  name: Buffer
  method: number
  crc: number
  compressedSize: number
  size: number
  offset: number
  dosTime: number
  dosDate: number
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()))
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  }
}

export class ZipWriter {
  private readonly fd: number
  private readonly entries: CentralEntry[] = []
  private offset = 0
  private finished = false

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true })
    this.fd = openSync(path, 'w')
  }

  get fileCount(): number {
    return this.entries.length
  }

  get bytes(): number {
    return this.offset
  }

  private write(buffer: Buffer): void {
    let written = 0
    while (written < buffer.length) {
      written += writeSync(this.fd, buffer, written, buffer.length - written)
    }
    this.offset += buffer.length
  }

  /** Ajoute un fichier. `store: true` : sans compression (le fichier `mimetype` d'un EPUB, les images). */
  addFile(
    name: string,
    data: Buffer | string,
    options: { store?: boolean; mtime?: Date } = {}
  ): void {
    if (this.finished) throw new Error('Archive déjà terminée')
    const raw = typeof data === 'string' ? Buffer.from(data, 'utf8') : data
    const nameBuffer = Buffer.from(name, 'utf8')
    if (this.entries.length >= MAX_ENTRIES || raw.length > MAX_32 || nameBuffer.length > 0xffff) {
      throw new AppError('limit-reached')
    }
    let method = 0
    let body = raw
    if (!options.store && raw.length > 0) {
      const deflated = deflateRawSync(raw, { level: 6 })
      if (deflated.length < raw.length) {
        method = 8
        body = deflated
      }
    }
    if (this.offset + body.length + 1024 > MAX_32) throw new AppError('limit-reached')
    const { time, date } = dosDateTime(options.mtime ?? new Date())
    const entry: CentralEntry = {
      name: nameBuffer,
      method,
      crc: crc32(raw),
      compressedSize: body.length,
      size: raw.length,
      offset: this.offset,
      dosTime: time,
      dosDate: date
    }
    const header = Buffer.alloc(30)
    header.writeUInt32LE(LOCAL_SIGNATURE, 0)
    header.writeUInt16LE(20, 4) // version nécessaire
    header.writeUInt16LE(0x0800, 6) // noms en UTF-8
    header.writeUInt16LE(method, 8)
    header.writeUInt16LE(time, 10)
    header.writeUInt16LE(date, 12)
    header.writeUInt32LE(entry.crc, 14)
    header.writeUInt32LE(entry.compressedSize, 18)
    header.writeUInt32LE(entry.size, 22)
    header.writeUInt16LE(nameBuffer.length, 26)
    header.writeUInt16LE(0, 28)
    this.write(header)
    this.write(nameBuffer)
    this.write(body)
    this.entries.push(entry)
  }

  /** Écrit le répertoire central, force l'écriture sur disque et ferme le fichier. */
  finish(): void {
    if (this.finished) return
    this.finished = true
    const centralStart = this.offset
    for (const e of this.entries) {
      const header = Buffer.alloc(46)
      header.writeUInt32LE(CENTRAL_SIGNATURE, 0)
      header.writeUInt16LE(20, 4)
      header.writeUInt16LE(20, 6)
      header.writeUInt16LE(0x0800, 8)
      header.writeUInt16LE(e.method, 10)
      header.writeUInt16LE(e.dosTime, 12)
      header.writeUInt16LE(e.dosDate, 14)
      header.writeUInt32LE(e.crc, 16)
      header.writeUInt32LE(e.compressedSize, 20)
      header.writeUInt32LE(e.size, 24)
      header.writeUInt16LE(e.name.length, 28)
      header.writeUInt32LE(e.offset, 42)
      this.write(header)
      this.write(e.name)
    }
    const centralSize = this.offset - centralStart
    if (this.offset > MAX_32) throw new AppError('limit-reached')
    const end = Buffer.alloc(22)
    end.writeUInt32LE(EOCD_SIGNATURE, 0)
    end.writeUInt16LE(this.entries.length, 8)
    end.writeUInt16LE(this.entries.length, 10)
    end.writeUInt32LE(centralSize, 12)
    end.writeUInt32LE(centralStart, 16)
    this.write(end)
    fsyncSync(this.fd)
    closeSync(this.fd)
  }

  /** Ferme sans terminer (échec en cours d'écriture). */
  abort(): void {
    if (this.finished) return
    this.finished = true
    try {
      closeSync(this.fd)
    } catch {
      /* déjà fermé */
    }
  }
}

/**
 * Écrit une archive de façon atomique : fichier `.partial` puis renommage. En cas d'échec, rien
 * n'est laissé sur le disque et un fichier existant du même nom reste intact.
 */
export function writeZipAtomic(
  finalPath: string,
  build: (zip: ZipWriter) => void
): { files: number; bytes: number } {
  const partial = `${finalPath}.${process.pid}.partial`
  const zip = new ZipWriter(partial)
  try {
    build(zip)
    zip.finish()
    const result = { files: zip.fileCount, bytes: zip.bytes }
    renameSync(partial, finalPath)
    return result
  } catch (error) {
    zip.abort()
    rmSync(partial, { force: true })
    if (error instanceof AppError) throw error
    throw new AppError('io-error', String(error))
  }
}
