/** Couverture : seuls PNG et JPEG (lus partout : Word, lecteurs EPUB), reconnus à la signature. */

export interface CoverImage {
  data: Buffer
  ext: 'png' | 'jpg'
  mime: 'image/png' | 'image/jpeg'
  width: number
  height: number
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Dimensions et type d'une image PNG ou JPEG ; null pour tout autre contenu (ou un fichier tronqué). */
export function readCoverImage(data: Buffer): CoverImage | null {
  if (data.length > 24 && data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const width = data.readUInt32BE(16)
    const height = data.readUInt32BE(20)
    if (width < 1 || height < 1 || width > 30_000 || height > 30_000) return null
    return { data, ext: 'png', mime: 'image/png', width, height }
  }
  if (data.length > 4 && data[0] === 0xff && data[1] === 0xd8) {
    let i = 2
    while (i + 9 < data.length) {
      if (data[i] !== 0xff) {
        i++
        continue
      }
      const marker = data[i + 1] as number
      if (marker === 0xff) {
        i++
        continue
      }
      // SOF0..SOF15 (sauf DHT, JPG, DAC) portent les dimensions.
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        const height = data.readUInt16BE(i + 5)
        const width = data.readUInt16BE(i + 7)
        if (width < 1 || height < 1) return null
        return { data, ext: 'jpg', mime: 'image/jpeg', width, height }
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2
        continue
      }
      i += 2 + data.readUInt16BE(i + 2)
    }
  }
  return null
}
