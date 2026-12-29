import type { CanvasSource, Map as MapView } from 'maplibre-gl'
import type { Corridor, Measure } from '../api'
import { draw, hourly, levelStarts, preparePicture, shades, type Picture, type Shades } from './heat'

const ID = 'weather'

/** The weather picture on the map. It glides from one hour to the next instead of jumping. */
export class HeatOverlay {
  private readonly map: MapView
  private readonly corridor: Corridor
  private readonly picture: Picture
  private readonly canvas = document.createElement('canvas')
  private readonly context: CanvasRenderingContext2D
  private readonly pixels: ImageData
  private hours: Float32Array[] = []
  private colors: Shades | null = null
  private shown = 0
  private frame = 0

  constructor(map: MapView, corridor: Corridor, below: string | undefined) {
    this.map = map
    this.corridor = corridor
    this.picture = preparePicture(corridor)
    this.canvas.width = this.picture.width
    this.canvas.height = this.picture.height
    this.context = this.canvas.getContext('2d')!
    this.pixels = this.context.createImageData(this.picture.width, this.picture.height)
    map.addSource(ID, {
      type: 'canvas',
      canvas: this.canvas,
      coordinates: this.picture.corners,
      animate: false,
    })
    map.addLayer({ id: ID, type: 'raster', source: ID, paint: { 'raster-fade-duration': 0 } }, below)
  }

  setMeasure(measure: Measure): void {
    this.hours = hourly(this.corridor, measure)
    this.colors = shades(levelStarts(this.corridor, measure))
    this.paint(this.shown)
  }

  /** Moves to an hour in the given time. 0 jumps there. */
  setHour(hour: number, milliseconds: number): void {
    cancelAnimationFrame(this.frame)
    const from = this.shown
    if (milliseconds === 0 || from === hour) {
      this.paint(hour)
      return
    }
    const started = performance.now()
    const step = (now: number) => {
      const part = Math.min(Math.max((now - started) / milliseconds, 0), 1)
      this.paint(from + (hour - from) * part)
      if (part < 1) this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  setVisible(visible: boolean): void {
    this.map.setLayoutProperty(ID, 'visibility', visible ? 'visible' : 'none')
  }

  remove(): void {
    cancelAnimationFrame(this.frame)
    // React may take the whole map away first.
    if (!this.map.style) return
    if (this.map.getLayer(ID)) this.map.removeLayer(ID)
    if (this.map.getSource(ID)) this.map.removeSource(ID)
  }

  private paint(hour: number): void {
    this.shown = hour
    if (!this.colors) return
    draw(this.picture, this.hours, this.colors, hour, this.pixels.data)
    this.context.putImageData(this.pixels, 0, 0)
    // Playing for a moment is how a canvas source is told to read the canvas again.
    const source = this.map.getSource<CanvasSource>(ID)
    source?.play()
    source?.pause()
  }
}
