/**
 * Turns the hourly grid from the server into a picture for any moment between two hours.
 *
 * Every pixel blends the four grid places around it, and the hour before with the hour after. A
 * map library's own heatmap layer shows how many points are close together, not how strong the
 * wind is, so the picture is drawn here.
 */
import type { Corridor, Measure } from '../api'
import { LEVELS } from '../risk'

export interface Picture {
  width: number
  height: number
  /** Corners as the map wants them: top left, top right, bottom right, bottom left. */
  corners: [[number, number], [number, number], [number, number], [number, number]]
  /** For each pixel the four cells around it and how much each one counts. */
  cells: Int32Array
  weights: Float32Array
  /** For each pixel how much of it is covered, from 0 to 1. This makes the soft edge. */
  cover: Float32Array
}

const SHADES = 1024
const MAX_SIDE = 560
const PER_CELL = 28

export function preparePicture(corridor: Corridor): Picture {
  const { grid, cells } = corridor
  const rows = cells.map((cell) => cell.row)
  const cols = cells.map((cell) => cell.col)
  const [bottom, top] = [Math.min(...rows) - 1, Math.max(...rows) + 1]
  const [left, right] = [Math.min(...cols) - 1, Math.max(...cols) + 1]
  const [south, north] = [mercator(bottom * grid), mercator(top * grid)]

  // The map stretches the picture between its corners, so the rows are spaced the way the map
  // spaces latitudes. Without this the weather would sit a few miles off.
  const tall = north - south
  const wide = ((right - left) * grid * Math.PI) / 180
  const scale = Math.min((right - left) * PER_CELL, MAX_SIDE, (MAX_SIDE * wide) / tall) / wide
  const width = Math.max(Math.round(wide * scale), 2)
  const height = Math.max(Math.round(tall * scale), 2)

  const picture: Picture = {
    width,
    height,
    corners: [
      [left * grid, top * grid],
      [right * grid, top * grid],
      [right * grid, bottom * grid],
      [left * grid, bottom * grid],
    ],
    cells: new Int32Array(width * height * 4),
    weights: new Float32Array(width * height * 4),
    cover: new Float32Array(width * height),
  }

  // A table of the whole rectangle, with -1 where the corridor has no place.
  const across = right - left + 1
  const table = new Int32Array(across * (top - bottom + 1)).fill(-1)
  cells.forEach((cell, i) => (table[(cell.row - bottom) * across + cell.col - left] = i))

  for (let y = 0; y < height; y++) {
    const row = latitude(north - ((y + 0.5) / height) * tall) / grid - bottom
    const up = row - Math.floor(row)
    for (let x = 0; x < width; x++) {
      const col = ((x + 0.5) / width) * (right - left)
      const over = col - Math.floor(col)
      const corner = Math.floor(row) * across + Math.floor(col)
      const pixel = y * width + x
      let total = 0
      for (let n = 0; n < 4; n++) {
        const cell = table[corner + (n & 1) + (n & 2 ? across : 0)]
        if (cell < 0) continue
        const weight = (n & 2 ? up : 1 - up) * (n & 1 ? over : 1 - over)
        picture.cells[pixel * 4 + n] = cell
        picture.weights[pixel * 4 + n] = weight
        total += weight
      }
      picture.cover[pixel] = smooth(total)
      for (let n = 0; n < 4 && total > 0; n++) picture.weights[pixel * 4 + n] /= total
    }
  }
  return picture
}

/** One array of values per hour, in the order of the cells. */
export function hourly(corridor: Corridor, measure: Measure): Float32Array[] {
  return Array.from({ length: corridor.hours + 1 }, (_, hour) =>
    Float32Array.from(corridor.cells, (cell) =>
      measure === 'risk' ? depth(corridor, cell, hour) : cell[measure][hour],
    ),
  )
}

/** Where each level starts on the scale of the values from `hourly`. */
export function levelStarts(corridor: Corridor, measure: Measure): number[] {
  return measure === 'risk' ? [1, 2, 3, 4] : corridor.level_starts[measure]
}

/**
 * How far into its level the weather is: 1.0 has just become Moderate and 1.9 is almost High.
 * Blending this between places gives natural shapes, where blending whole levels gives diamonds.
 * The level itself always comes from the server.
 */
function depth(corridor: Corridor, cell: Corridor['cells'][number], hour: number): number {
  const level = cell.risk[hour]
  const furthest = Math.max(
    ...(['wind', 'rain', 'snow'] as const).map((measure) => {
      const starts = corridor.level_starts[measure]
      const value = cell[measure][hour]
      const reached = levelOf(value, starts)
      if (reached === starts.length) return reached
      const from = reached ? starts[reached - 1] : 0
      return reached + (value - from) / (starts[reached] - from)
    }),
  )
  return Math.min(Math.max(furthest, level), level + 0.99)
}

export interface Shades {
  colors: Uint8ClampedArray
  /** The value of the last shade. Anything above it gets the same colour. */
  max: number
}

/**
 * Colours for every value from 0 up. A value at or above a level's start always has the full
 * colour of that level; the blend sits just below the start.
 */
export function shades(starts: number[]): Shades {
  const max = starts[3] * 1.1
  const colors = new Uint8ClampedArray(SHADES * 4)
  const paint = LEVELS.map(({ color }, level) => [
    ...[1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)),
    level === 0 ? 60 : 165, // low risk stays faint, so the trouble stands out
  ])
  for (let i = 0; i < SHADES; i++) {
    const value = (i / (SHADES - 1)) * max
    const level = levelOf(value, starts)
    const next = starts[level]
    const from = level ? starts[level - 1] : 0
    const blend = next === undefined ? 0 : smooth((value - next) / ((next - from) * 0.75) + 1)
    const above = next === undefined ? level : levelOf(next, starts)
    for (let n = 0; n < 4; n++) {
      colors[i * 4 + n] = paint[level][n] + (paint[above][n] - paint[level][n]) * blend
    }
  }
  return { colors, max }
}

export function levelOf(value: number, starts: number[]): number {
  return starts.filter((start) => value >= start).length
}

export function draw(
  picture: Picture,
  hours: Float32Array[],
  { colors, max }: Shades,
  hour: number,
  out: Uint8ClampedArray,
): void {
  const at = Math.min(Math.max(hour, 0), hours.length - 1)
  const before = hours[Math.floor(at)]
  const after = hours[Math.ceil(at)]
  const part = at - Math.floor(at)
  const values = before.map((value, cell) => value + (after[cell] - value) * part)
  const toShade = (SHADES - 1) / max

  // This loop runs for every frame, so it is written out in full.
  const { cells, weights, cover } = picture
  for (let pixel = 0, n = 0; pixel < cover.length; pixel++, n += 4) {
    if (cover[pixel] === 0) continue
    const value =
      weights[n] * values[cells[n]] +
      weights[n + 1] * values[cells[n + 1]] +
      weights[n + 2] * values[cells[n + 2]] +
      weights[n + 3] * values[cells[n + 3]]
    const shade = Math.min(Math.floor(value * toShade + 1e-3), SHADES - 1) * 4
    out[n] = colors[shade]
    out[n + 1] = colors[shade + 1]
    out[n + 2] = colors[shade + 2]
    out[n + 3] = colors[shade + 3] * cover[pixel]
  }
}

function smooth(value: number): number {
  const t = Math.min(Math.max(value, 0), 1)
  return t * t * (3 - 2 * t)
}

function mercator(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
}

function latitude(y: number): number {
  return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI
}
