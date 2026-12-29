import { describe, expect, it } from 'vitest'
import type { Corridor } from '../api'
import { LEVELS } from '../risk'
import { draw, hourly, levelOf, levelStarts, preparePicture, shades } from './heat'

const STARTS = { wind: [25, 35, 45, 55], rain: [0.1, 0.25, 0.5, 1], snow: [0.5, 1, 2, 3] }

function corridor(wind: (row: number, col: number) => number[]): Corridor {
  const cells = [160, 161, 162].flatMap((row) =>
    [-420, -419, -418, -417].map((col) => ({
      row,
      col,
      wind: wind(row, col),
      rain: [0, 0],
      snow: [0, 0],
      risk: [0, 0],
    })),
  )
  return { grid: 0.25, departs_unix: 0, hours: 1, level_starts: STARTS, cells }
}

function rgb(level: number) {
  return [1, 3, 5].map((at) => parseInt(LEVELS[level].color.slice(at, at + 2), 16))
}

function shadeOf(value: number, starts: number[]) {
  const { colors, max } = shades(starts)
  const i = Math.min(Math.ceil((value / max) * 1023), 1023) * 4
  return [...colors.slice(i, i + 3)]
}

function render(data: Corridor, hour: number) {
  const picture = preparePicture(data)
  const out = new Uint8ClampedArray(picture.width * picture.height * 4)
  draw(picture, hourly(data, 'wind'), shades(levelStarts(data, 'wind')), hour, out)
  const middle = (Math.floor(picture.height / 2) * picture.width + Math.floor(picture.width / 2)) * 4
  return { picture, out, middle: [...out.slice(middle, middle + 3)] }
}

describe('colours', () => {
  it.each([
    [0, 0],
    [25, 1],
    [35, 2],
    [45, 3],
    [55, 4],
    [200, 4],
  ])('shows %d mph as level %d', (mph, level) => {
    expect(shadeOf(mph, STARTS.wind)).toEqual(rgb(level))
  })

  it('skips the levels a heavy load leaves empty', () => {
    const heavy = [25, 35, 35, 45]
    expect(levelOf(35, heavy)).toBe(3)
    expect(shadeOf(35, heavy)).toEqual(rgb(3))
    expect(shadeOf(45, heavy)).toEqual(rgb(4))
  })
})

describe('risk', () => {
  it('keeps the level the server gave and adds how far into it the weather is', () => {
    const data = corridor(() => [30, 30])
    data.cells.forEach((cell) => (cell.risk = [1, 3]))
    const [first, second] = hourly(data, 'risk')
    expect(first[0]).toBeCloseTo(1.5) // 30 mph is halfway between 25 and 35
    expect(second[0]).toBe(3)
    expect(levelStarts(data, 'risk')).toEqual([1, 2, 3, 4])
  })
})

describe('picture', () => {
  it('blends the hour before with the hour after', () => {
    const data = corridor(() => [0, 72])
    expect(render(data, 0).middle).toEqual(rgb(0))
    expect(render(data, 1).middle).toEqual(rgb(4))
    // Halfway is 36 mph.
    expect(render(data, 0.5).middle).toEqual(rgb(2))
  })

  it('puts a windy place where it is on the map', () => {
    const data = corridor((_, col) => (col <= -419 ? [60, 60] : [0, 0]))
    const { picture, out } = render(data, 0)
    const row = Math.floor(picture.height / 2) * picture.width
    const at = (share: number) => {
      const pixel = (row + Math.floor(picture.width * share)) * 4
      return [...out.slice(pixel, pixel + 3)]
    }
    expect(at(0.25)).toEqual(rgb(4))
    expect(at(0.75)).toEqual(rgb(0))
  })

  it('fades out towards the edge and is empty in the corner', () => {
    const { picture } = render(corridor(() => [0, 0]), 0)
    const middle = Math.floor(picture.height / 2) * picture.width
    expect(picture.cover[middle + Math.floor(picture.width / 2)]).toBeCloseTo(1)
    expect(picture.cover[middle]).toBeLessThan(0.1)
    expect(picture.cover[0]).toBeLessThan(0.01)
  })

  it('stays small enough to redraw on every frame', () => {
    const { picture } = render(corridor(() => [0, 0]), 0)
    expect(Math.max(picture.width, picture.height)).toBeLessThanOrEqual(560)
  })
})
