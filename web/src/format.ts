/** Times are shown on the local clock of the place they belong to, never on the reader's own. */

const DAY_TIME = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})
const DATE_TIME = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})

/** "2:14 PM" */
export function timeOnly(unix: number, utcOffset: number): string {
  return dayTime(unix, utcOffset).slice(4)
}

/** "Thu 2:14 PM" */
export function dayTime(unix: number, utcOffset: number): string {
  return DAY_TIME.format((unix + utcOffset) * 1000).replace(',', '')
}

/** "Thu, Dec 31, 2:14 PM" */
export function dateTime(unix: number, utcOffset: number): string {
  return DATE_TIME.format((unix + utcOffset) * 1000)
}

/** The same for a local time without a zone, such as 2026-12-31T08:00. */
export function localDateTime(local: string): string {
  return DATE_TIME.format(new Date(`${local}Z`))
}

export function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`
}

/** "I-90 E and US-12 E", or "I-90 E, the northern way" */
export function routeName({ roads, side }: { roads: string[]; side: string }): string {
  return roads.join(' and ') + (side && `, the ${side} way`)
}

export function whole(value: number): string {
  return Math.round(value).toLocaleString('en-US')
}

/** Rain and snow: "0", "under 0.01" or "0.25". */
export function inches(value: number): string {
  if (value === 0) return '0'
  return value < 0.01 ? '<0.01' : value.toFixed(2)
}

/** What the clock says in a time zone, some hours from now, as 2026-12-31T08:00. */
export function clockIn(timezone: string, hoursAhead = 0): string {
  const at = new Date(Date.now() + hoursAhead * 3_600_000)
  return at.toLocaleString('sv-SE', { timeZone: timezone }).slice(0, 16).replace(' ', 'T')
}
