import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { crc32, inflateRawSync } from 'node:zlib'
import { AppError } from '@shared/errors'

/**
 * Lecture d'un ZIP sur disque, une entrée à la fois (l'archive entière n'est jamais en mémoire).
 * Prévu pour les archives d'IMAGINA et les dossiers zippés par un système : pas de ZIP64, pas
 * d'archive chiffrée. Chaque entrée est vérifiée (taille annoncée, somme de contrôle).
 */

export interface ZipFileEntry {
  name: string
  method: number
  flags: number
  crc: number
  compressedSize: number
  uncompressedSize: number
  localOffset: number
  /** Attributs externes (les 16 bits de poids fort portent le mode Unix). */
  externalAttrs: number
}

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const MAX_ENTRIES = 20_000
const MAX_CENTRAL_BYTES = 16 * 1024 * 1024

export class ZipFile {
  private constructor(
    private readonly fd: number,
    readonly entries: ZipFileEntry[]
  ) {}

  /** Ouvre l'archive et lit son répertoire central. Lève `archive-invalid` si ce n'est pas un ZIP lisible. */
  static open(path: string): ZipFile {
    let fd: number
    try {
      fd = openSync(path, 'r')
    } catch {
      throw new AppError('io-error')
    }
    try {
      return new ZipFile(fd, readCentral(fd))
    } catch (error) {
      closeSync(fd)
      throw error
    }
  }

  /** Contenu décompressé d'une entrée, vérifié ; `maxBytes` borne la taille. */
  read(entry: ZipFileEntry, maxBytes: number): Buffer {
    if (entry.uncompressedSize > maxBytes) throw new AppError('archive-too-large')
    const local = Buffer.alloc(30)
    if (
      readSync(this.fd, local, 0, 30, entry.localOffset) !== 30 ||
      local.readUInt32LE(0) !== LOCAL
    ) {
      throw new AppError('archive-invalid')
    }
    const start = entry.localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28)
    const raw = Buffer.alloc(entry.compressedSize)
    let got = 0
    while (got < raw.length) {
      const n = readSync(this.fd, raw, got, raw.length - got, start + got)
      if (n <= 0) throw new AppError('archive-invalid')
      got += n
    }
    let data: Buffer
    try {
      if (entry.method === 0) data = raw
      else if (entry.method === 8) {
        data = inflateRawSync(raw, { maxOutputLength: Math.max(entry.uncompressedSize, 1) })
      } else throw new AppError('archive-invalid')
    } catch (error) {
      throw error instanceof AppError ? error : new AppError('archive-invalid')
    }
    if (data.length !== entry.uncompressedSize || crc32(data) !== entry.crc) {
      throw new AppError('archive-invalid')
    }
    return data
  }

  close(): void {
    try {
      closeSync(this.fd)
    } catch {
      /* déjà fermé */
    }
  }
}

function readCentral(fd: number): ZipFileEntry[] {
  const size = fstatSync(fd).size
  if (size < 22) throw new AppError('archive-invalid')
  const tailLength = Math.min(size, 22 + 0xffff)
  const tail = Buffer.alloc(tailLength)
  readSync(fd, tail, 0, tailLength, size - tailLength)
  let eocd = -1
  for (let i = tailLength - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new AppError('archive-invalid')
  const count = tail.readUInt16LE(eocd + 10)
  const centralSize = tail.readUInt32LE(eocd + 12)
  const centralStart = tail.readUInt32LE(eocd + 16)
  // 0xFFFF / 0xFFFFFFFF : ZIP64, non pris en charge.
  if (count === 0xffff || centralSize === 0xffffffff || centralStart === 0xffffffff) {
    throw new AppError('archive-too-large')
  }
  if (count > MAX_ENTRIES) throw new AppError('archive-too-large')
  if (centralSize > MAX_CENTRAL_BYTES || centralStart + centralSize > size) {
    throw new AppError('archive-invalid')
  }
  const central = Buffer.alloc(centralSize)
  if (readSync(fd, central, 0, centralSize, centralStart) !== centralSize) {
    throw new AppError('archive-invalid')
  }
  const entries: ZipFileEntry[] = []
  let offset = 0
  for (let n = 0; n < count; n++) {
    if (offset + 46 > central.length || central.readUInt32LE(offset) !== CENTRAL) {
      throw new AppError('archive-invalid')
    }
    const nameLength = central.readUInt16LE(offset + 28)
    const extraLength = central.readUInt16LE(offset + 30)
    const commentLength = central.readUInt16LE(offset + 32)
    const end = offset + 46 + nameLength
    if (end > central.length) throw new AppError('archive-invalid')
    const compressedSize = central.readUInt32LE(offset + 20)
    const uncompressedSize = central.readUInt32LE(offset + 24)
    const localOffset = central.readUInt32LE(offset + 42)
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      throw new AppError('archive-too-large')
    }
    entries.push({
      name: central.toString('utf8', offset + 46, end),
      method: central.readUInt16LE(offset + 10),
      flags: central.readUInt16LE(offset + 8),
      crc: central.readUInt32LE(offset + 16),
      compressedSize,
      uncompressedSize,
      localOffset,
      externalAttrs: central.readUInt32LE(offset + 38)
    })
    offset = end + extraLength + commentLength
  }
  return entries
}
