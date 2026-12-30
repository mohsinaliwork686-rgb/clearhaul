import type { Place, Trip } from '../api'
import { clockIn } from '../format'

export const STEPS = [10, 25, 50]
export const MAX_LOAD = 80_000
export const DAYS_AHEAD = 14

/** The form while it is being filled in. */
export interface Draft {
  origin: Place | null
  destination: Place | null
  departs: string
  loadLb: string
  every: number
}

type Errors = Partial<Record<keyof Draft, string>>

/** Tomorrow at 8 in the morning. */
export function tomorrow(timezone: string): string {
  return `${clockIn(timezone, 24).slice(0, 10)}T08:00`
}

export function blankTrip(): Draft {
  return {
    origin: null,
    destination: null,
    departs: tomorrow('America/Chicago'),
    loadLb: '35000',
    every: 25,
  }
}

export function check(draft: Draft): { errors: Errors; ready: Trip | null } {
  const { origin, destination, departs, every } = draft
  const loadLb = Number(draft.loadLb)
  const errors: Errors = {}
  if (!origin) errors.origin = 'Pick a place from the list'
  if (!destination) errors.destination = 'Pick a place from the list'
  else if (origin && origin.lat === destination.lat && origin.lon === destination.lon)
    errors.destination = 'This is the same place as the origin'
  if (draft.loadLb.trim() === '' || !(loadLb >= 0 && loadLb <= MAX_LOAD))
    errors.loadLb = 'Enter a weight from 0 to 80,000 lb'

  // A street address comes without a time zone. Pacific is the last one to reach a time, so it never
  // refuses a time that is still fine; the server knows the real zone and checks again.
  const zone = origin?.timezone ?? 'America/Los_Angeles'
  if (!departs) errors.departs = 'Pick a date and time'
  else if (departs < clockIn(zone, -0.25)) errors.departs = 'This time has already passed at the origin'
  else if (departs > clockIn(zone, DAYS_AHEAD * 24))
    errors.departs = `Pick a time in the next ${DAYS_AHEAD} days, where a forecast exists`

  const fine = origin && destination && Object.keys(errors).length === 0
  return { errors, ready: fine ? { origin, destination, departs, loadLb, every } : null }
}

const place = (label: string, lat: number, lon: number, timezone: string): Place => ({
  label,
  lat,
  lon,
  timezone,
})

/** Trips to try with one click. Coordinates are what the place search returns. */
export function examples(): Trip[] {
  const cheyenne = place('Cheyenne, WY', 41.13998, -104.82025, 'America/Denver')
  const saltLake = place('Salt Lake City, UT', 40.76078, -111.89105, 'America/Denver')
  const sacramento = place('Sacramento, CA', 38.58157, -121.4944, 'America/Los_Angeles')
  const seattle = place('Seattle, WA', 47.60621, -122.33207, 'America/Los_Angeles')
  const billings = place('Billings, MT', 45.78329, -108.50069, 'America/Denver')
  const trip = (origin: Place, destination: Place, loadLb: number, every: number): Trip => ({
    origin,
    destination,
    departs: tomorrow(origin.timezone!),
    loadLb,
    every,
  })
  return [
    trip(sacramento, saltLake, 42_000, 10),
    trip(cheyenne, saltLake, 35_000, 10),
    trip(seattle, billings, 44_000, 25),
  ]
}
