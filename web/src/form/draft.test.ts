import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Place } from '../api'
import { blankTrip, check, type Draft } from './draft'

const place = (label: string, lat: number, timezone: string | null): Place => ({
  label,
  lat,
  lon: -100,
  timezone,
})
const trip = (part: Partial<Draft>): Draft => ({
  ...blankTrip(),
  origin: place('Denver, CO', 39.7, 'America/Denver'),
  destination: place('Dallas, TX', 32.8, 'America/Chicago'),
  departs: '2026-12-31T09:00',
  ...part,
})

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 16) }) // 9:00 in Denver, 8:00 in Los Angeles
})
afterEach(() => {
  vi.useRealTimers()
})

it('accepts a complete trip and turns the weight into a number', () => {
  expect(check(trip({ loadLb: '42000' })).ready).toMatchObject({ loadLb: 42_000, every: 25 })
})

it('reads the departure on the clock at the origin', () => {
  expect(check(trip({ departs: '2026-12-31T08:30' })).errors.departs).toMatch('already passed')
  expect(check(trip({ departs: '2026-12-31T08:50' })).ready).not.toBeNull()
})

it('leaves the last word to the server when the time zone is unknown', () => {
  const origin = place('1 Main St, Los Angeles, CA', 34, null)
  expect(check(trip({ origin, departs: '2026-12-31T08:30' })).ready).not.toBeNull()
})

it.each([
  [{ origin: null }, 'origin'],
  [{ destination: place('Denver, CO', 39.7, 'America/Denver') }, 'destination'],
  [{ loadLb: '' }, 'loadLb'],
  [{ loadLb: '-1' }, 'loadLb'],
  [{ loadLb: '80001' }, 'loadLb'],
  [{ departs: '' }, 'departs'],
  [{ departs: '2027-02-01T08:00' }, 'departs'],
] as [Partial<Draft>, keyof Draft][])('points at the field that needs a look: %o', (part, field) => {
  const { errors, ready } = check(trip(part))
  expect(ready).toBeNull()
  expect(Object.keys(errors)).toEqual([field])
})
