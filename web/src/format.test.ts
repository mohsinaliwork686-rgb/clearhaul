import { expect, it } from 'vitest'
import { dayTime, duration, inches, localDateTime } from './format'

const NOON_UTC = Date.UTC(2026, 11, 31, 12) / 1000

it('shows the time on the clock of the place', () => {
  expect(dayTime(NOON_UTC, -7 * 3600)).toBe('Thu 5:00 AM')
  expect(dayTime(NOON_UTC, -13 * 3600)).toBe('Wed 11:00 PM')
  expect(localDateTime('2026-12-31T08:00')).toBe('Thu, Dec 31, 8:00 AM')
})

it('rounds a duration to the minute', () => {
  expect(duration(3599)).toBe('1 h 0 min')
  expect(duration(45 * 60)).toBe('45 min')
})

it('keeps a trace of rain apart from none', () => {
  expect(inches(0)).toBe('0')
  expect(inches(0.004)).toBe('<0.01')
  expect(inches(0.25)).toBe('0.25')
})
