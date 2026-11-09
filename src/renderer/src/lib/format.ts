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

/** Date locale depuis un jour AAAA-MM-JJ (sans passer par UTC : le jour ne glisse jamais). */
export function dayToDate(day: string): Date {
  return new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)))
}

/** « 6 novembre 2026 » depuis un jour AAAA-MM-JJ. */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(dayToDate(day))
}

/** « 6 nov. » depuis un jour AAAA-MM-JJ. */
export function formatDayShort(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(dayToDate(day))
}

/** « nov. 2026 » depuis un jour AAAA-MM-JJ. */
export function formatMonthYear(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', { month: 'short', year: 'numeric' }).format(
    dayToDate(day)
  )
}

/** « lundi 6 novembre » depuis un jour AAAA-MM-JJ. */
export function formatDayWithWeekday(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(dayToDate(day))
}

/** Heure locale « 09:02 » depuis un instant ISO. */
export function formatClock(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date)
}
