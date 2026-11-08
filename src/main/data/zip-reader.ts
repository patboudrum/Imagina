import { inflateRawSync } from 'node:zlib'

/**
 * Lecture minimale d'une archive ZIP en mémoire (suffisante pour un document DOCX).
 * Uniquement la lecture d'une entrée précise ; jamais d'écriture sur le disque, et la taille
 * décompressée est bornée (protection contre les archives piégées).
 */

export interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  uncompressedSize: number
  localOffset: number
}

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const MAX_ENTRIES = 20_000

/** Entrées du répertoire central ; tableau vide si l'archive n'est pas un ZIP lisible. */
export function listZipEntries(data: Buffer): ZipEntry[] {
  // Fin du répertoire central : dans les 64 Kio + 22 octets de fin de fichier.
  const minOffset = Math.max(0, data.length - 22 - 0xffff)
  let eocd = -1
  for (let i = data.length - 22; i >= minOffset; i--) {
    if (data.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i
      break
    }
  }
  if (eocd < 0) return []
  const count = data.readUInt16LE(eocd + 10)
  let offset = data.readUInt32LE(eocd + 16)
  if (count > MAX_ENTRIES) return []
  const entries: ZipEntry[] = []
  for (let n = 0; n < count; n++) {
    if (offset + 46 > data.length || data.readUInt32LE(offset) !== CENTRAL_SIGNATURE) return []
    const nameLength = data.readUInt16LE(offset + 28)
    const extraLength = data.readUInt16LE(offset + 30)
    const commentLength = data.readUInt16LE(offset + 32)
    const end = offset + 46 + nameLength
    if (end > data.length) return []
    entries.push({
      name: data.toString('utf8', offset + 46, end),
      method: data.readUInt16LE(offset + 10),
      compressedSize: data.readUInt32LE(offset + 20),
      uncompressedSize: data.readUInt32LE(offset + 24),
      localOffset: data.readUInt32LE(offset + 42)
    })
    offset = end + extraLength + commentLength
  }
  return entries
}

/** Contenu d'une entrée, ou null (introuvable, méthode inconnue, trop volumineuse, corrompue). */
export function readZipEntry(data: Buffer, entry: ZipEntry, maxBytes: number): Buffer | null {
  if (entry.uncompressedSize > maxBytes) return null
  const header = entry.localOffset
  if (header + 30 > data.length || data.readUInt32LE(header) !== LOCAL_SIGNATURE) return null
  const start = header + 30 + data.readUInt16LE(header + 26) + data.readUInt16LE(header + 28)
  const end = start + entry.compressedSize
  if (end > data.length) return null
  const raw = data.subarray(start, end)
  try {
    if (entry.method === 0) return raw.length <= maxBytes ? Buffer.from(raw) : null
    if (entry.method === 8) return inflateRawSync(raw, { maxOutputLength: maxBytes })
  } catch {
    return null
  }
  return null
}
