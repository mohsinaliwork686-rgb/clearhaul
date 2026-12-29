/** What the server sends and expects. The names match the JSON. */

export type Risk = 0 | 1 | 2 | 3 | 4
export type Measure = 'risk' | 'wind' | 'rain' | 'snow'

export interface Place {
  label: string
  lat: number
  lon: number
  timezone: string | null
}

export interface Trip {
  origin: Place
  destination: Place
  /** Local time at the origin, as 2026-12-31T08:00. */
  departs: string
  loadLb: number
  every: number
}

export interface Checkpoint {
  mile: number
  lat: number
  lon: number
  arrives_unix: number
  utc_offset: number
  wind_mph: number
  gust_mph: number
  rain_in_hr: number
  snow_in_hr: number
  risk: Risk
  cause: '' | 'wind' | 'rain' | 'snow'
  load_rule: boolean
}

export interface Stretch {
  from_mile: number
  to_mile: number
  risk: Risk
  line: [lon: number, lat: number][]
}

export interface Route {
  id: string
  rank: number
  /** The main roads, such as I-80 W and US-40 W. */
  roads: string[]
  /** "northern" and so on, when another route has the same main roads. */
  side: string
  miles: number
  seconds: number
  worst: Risk
  average_risk: number
  risk_miles: number[]
  stretches: Stretch[]
  checkpoints: Checkpoint[]
}

export interface Plan {
  departs_unix: number
  every: number
  load_lb: number
  recommended: string | null
  reason: string
  routes: Route[]
}

export interface Corridor {
  grid: number
  departs_unix: number
  hours: number
  level_starts: Record<Exclude<Measure, 'risk'>, number[]>
  cells: ({ row: number; col: number } & Record<Measure, number[]>)[]
}

export class ApiError extends Error {
  /** Seconds until it makes sense to ask again, when the server knows. */
  retryAfter: number | null

  constructor(message: string, retryAfter: number | null = null) {
    super(message)
    this.retryAfter = retryAfter
  }
}

export async function searchPlaces(text: string, signal: AbortSignal): Promise<Place[]> {
  const found = await send<{ places: Place[] }>(`places?q=${encodeURIComponent(text)}`, { signal })
  return found.places
}

export function planTrip(trip: Trip, signal: AbortSignal): Promise<Plan> {
  return post(
    'plan',
    {
      origin: { lat: trip.origin.lat, lon: trip.origin.lon },
      destination: { lat: trip.destination.lat, lon: trip.destination.lon },
      departs: trip.departs,
      load_lb: trip.loadLb,
      every: trip.every,
    },
    signal,
  )
}

export function corridorWeather(plan: Plan, signal: AbortSignal): Promise<Corridor> {
  const lines = plan.routes.map((route) =>
    route.stretches.flatMap((stretch) => stretch.line.map(([lon, lat]) => [lat, lon])),
  )
  return post('corridor', { lines, departs_unix: plan.departs_unix, load_lb: plan.load_lb }, signal)
}

function post<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
  return send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

async function send<T>(path: string, options: RequestInit): Promise<T> {
  let answer: Response
  try {
    answer = await fetch(`/api/${path}`, options)
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiError('No connection to the server. Check your internet and try again.')
  }
  const body = await answer.json().catch(() => null)
  if (!answer.ok) {
    throw new ApiError(
      body?.message ?? 'Something went wrong on our side. Please try again.',
      body?.retry_after ?? null,
    )
  }
  return body as T
}
