const numberFormat = new Intl.NumberFormat('fr-FR')

/** Nombre à la française (espace fine insécable entre les milliers). */
export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** Date lisible en français (ex. « 6 novembre 2026 »). */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(date)
}

/** Date et heure lisibles en français (ex. « 6 novembre 2026, 14:05 »). */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(date)
}
