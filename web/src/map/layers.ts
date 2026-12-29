import type { FeatureCollection, LineString, Point } from 'geojson'
import type { ExpressionSpecification, GeoJSONSource, Map as MapView } from 'maplibre-gl'
import type { Plan, Route } from '../api'
import { LEVELS } from '../risk'

const NOTHING: FeatureCollection = { type: 'FeatureCollection', features: [] }
const RISK_COLOR = [
  'match',
  ['get', 'risk'],
  ...LEVELS.flatMap(({ color }, level) => [level, color]),
  '#888',
] as unknown as ExpressionSpecification
const chosen = (yes: number, no: number): ExpressionSpecification => [
  'case',
  ['get', 'chosen'],
  yes,
  no,
]

/** The first label layer. Routes and weather go below it, so town names stay readable. */
export function firstLabel(map: MapView): string | undefined {
  return map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
}

export function addTripLayers(map: MapView): void {
  const below = firstLabel(map)
  for (const id of ['routes', 'checkpoints', 'truck']) {
    map.addSource(id, { type: 'geojson', data: NOTHING })
  }
  const order: ExpressionSpecification = chosen(1, 0)
  map.addLayer(
    {
      id: 'route-edges',
      type: 'line',
      source: 'routes',
      layout: { 'line-join': 'round', 'line-sort-key': order },
      paint: { 'line-color': '#12344d', 'line-width': chosen(9, 5) },
    },
    below,
  )
  map.addLayer(
    {
      id: 'route-lines',
      type: 'line',
      source: 'routes',
      layout: { 'line-join': 'round', 'line-sort-key': order },
      paint: { 'line-color': RISK_COLOR, 'line-width': chosen(6, 3) },
    },
    below,
  )
  // Wide and invisible, so a route is easy to hit with a finger.
  map.addLayer({
    id: 'route-touch',
    type: 'line',
    source: 'routes',
    paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 20 },
  })
  map.addLayer({
    id: 'checkpoints',
    type: 'circle',
    source: 'checkpoints',
    layout: { 'circle-sort-key': order },
    paint: {
      'circle-color': RISK_COLOR,
      'circle-stroke-color': '#fff',
      'circle-stroke-width': chosen(2, 1),
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        chosen(3, 1.5),
        6,
        chosen(5.5, 3),
        9,
        chosen(9, 6),
      ] as ExpressionSpecification,
    },
  })
  map.addLayer({
    id: 'truck',
    type: 'circle',
    source: 'truck',
    paint: {
      'circle-radius': 13,
      'circle-opacity': 0,
      'circle-stroke-color': '#12344d',
      'circle-stroke-width': 3,
    },
  })
}

export function showRoutes(map: MapView, plan: Plan | null, selected: string | null): void {
  const lines: FeatureCollection<LineString> = { type: 'FeatureCollection', features: [] }
  const points: FeatureCollection<Point> = { type: 'FeatureCollection', features: [] }
  for (const route of plan?.routes ?? []) {
    const shared = { route: route.id, chosen: route.id === selected }
    for (const { risk, line } of route.stretches) {
      lines.features.push({
        type: 'Feature',
        properties: { ...shared, risk },
        geometry: { type: 'LineString', coordinates: line },
      })
    }
    route.checkpoints.forEach(({ risk, lon, lat }, index) =>
      points.features.push({
        type: 'Feature',
        properties: { ...shared, risk, index },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      }),
    )
  }
  map.getSource<GeoJSONSource>('routes')?.setData(lines)
  map.getSource<GeoJSONSource>('checkpoints')?.setData(points)
}

/** A ring around the checkpoint that the truck is closest to at the hour on the slider. */
export function showTruck(map: MapView, place: { lon: number; lat: number } | null): void {
  map.getSource<GeoJSONSource>('truck')?.setData(
    place
      ? {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
        }
      : NOTHING,
  )
}

/** The checkpoint that is furthest from the other routes: a clear spot for the route's number. */
export function clearSpot(route: Route, others: Route[]): [number, number] {
  const rest = others.flatMap((other) => other.checkpoints)
  const middle = route.checkpoints.length / 2
  let best = { gap: -1, spot: [0, 0] as [number, number] }
  route.checkpoints.forEach((point, index) => {
    const alone = rest.length
      ? Math.min(...rest.map((other) => Math.hypot(other.lat - point.lat, other.lon - point.lon)))
      : 1
    const gap = alone - Math.abs(index - middle) * 1e-4 // near the middle when it's a draw
    if (gap > best.gap || index === 0) best = { gap, spot: [point.lon, point.lat] }
  })
  return best.spot
}
