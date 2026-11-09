const DARK_INK = '#1b1917'
const LIGHT_INK = '#ffffff'

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16)
  const lin = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

/**
 * Encre (blanc ou presque noir) la plus contrastée sur un fond donné : le texte posé sur la
 * couleur d'un statut, choisie par l'utilisateur, reste lisible quelle qu'elle soit.
 */
export function readableOn(hex: string): string {
  if (!/^#?[0-9a-f]{6}$/iu.test(hex)) return 'var(--color-on-accent)'
  const bg = luminance(hex)
  const withLight = 1.05 / (bg + 0.05)
  const withDark = (bg + 0.05) / (luminance(DARK_INK) + 0.05)
  return withDark > withLight ? DARK_INK : LIGHT_INK
}
