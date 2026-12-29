import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import {
  LngLatBounds,
  Map as MapView,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
  type MapLayerMouseEvent,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import './map.css'
import type { Corridor, Measure, Plan, Trip } from '../api'
import { duration, routeName, whole } from '../format'
import { LEVELS } from '../risk'
import { CheckpointDetails } from './CheckpointDetails'
import { HeatOverlay } from './HeatOverlay'
import { addTripLayers, clearSpot, firstLabel, showRoutes, showTruck } from './layers'

setWorkerUrl(workerUrl) // Vite moves the file, so the library can't find it on its own

const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const LOWER_48: [number, number, number, number] = [-125, 24, -66, 50]
const CREDITS =
  'Routes © TomTom | Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0)'

interface Props {
  trip: Trip | null
  plan: Plan | null
  selected: string | null
  onSelect: (route: string) => void
  /** Index of the open checkpoint on the selected route. */
  checkpoint: number | null
  onCheckpoint: (index: number | null) => void
  corridor: Corridor | null
  measure: Measure
  heatVisible: boolean
  hour: number
  /** How long the weather takes to glide to the hour, in milliseconds. */
  glide: number
  truckAt: number | null
}

export default function TripMap(props: Props) {
  const { trip, plan, selected, checkpoint, corridor, measure, heatVisible, hour, glide } = props
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapView | null>(null)
  const [tilesFailed, setTilesFailed] = useState(false)
  const [popupBox] = useState(() => document.createElement('div'))
  const overlay = useRef<HeatOverlay | null>(null)

  // Map events are set once, so they read the newest callbacks from here.
  const actions = useRef(props)
  useEffect(() => {
    actions.current = props
  })

  useEffect(() => {
    const view = new MapView({
      container: box.current!,
      style: STYLE,
      bounds: LOWER_48,
      fitBoundsOptions: { padding: 20 },
      attributionControl: { compact: true, customAttribution: CREDITS },
      dragRotate: false,
      pitchWithRotate: false,
    })
    view.touchZoomRotate.disableRotation()
    view.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    view.addControl(new ScaleControl({ unit: 'imperial' }), 'bottom-left')
    view.once('style.load', () => {
      addTripLayers(view)
      setMap(view)
    })
    view.on('error', () => {
      if (!view.isStyleLoaded()) setTilesFailed(true)
    })
    view.on('load', () => setTilesFailed(false))

    view.on('click', 'route-touch', (event: MapLayerMouseEvent) => {
      const onPoint = view.queryRenderedFeatures(event.point, { layers: ['checkpoints'] })
      const route = event.features?.[0].properties.route
      if (route && !onPoint.length) actions.current.onSelect(route)
    })
    view.on('click', 'checkpoints', (event: MapLayerMouseEvent) => {
      const { route, index } = event.features![0].properties
      if (route !== actions.current.selected) actions.current.onSelect(route)
      actions.current.onCheckpoint(index)
    })
    for (const layer of ['route-touch', 'checkpoints']) {
      view.on('mouseenter', layer, () => (view.getCanvas().style.cursor = 'pointer'))
      view.on('mouseleave', layer, () => (view.getCanvas().style.cursor = ''))
    }
    return () => {
      setMap(null)
      view.remove()
    }
  }, [])

  useEffect(() => {
    if (map) showRoutes(map, plan, selected)
  }, [map, plan, selected])

  useEffect(() => {
    if (!map || !plan) return
    const bounds = new LngLatBounds()
    for (const route of plan.routes)
      for (const stretch of route.stretches) for (const point of stretch.line) bounds.extend(point)
    map.resize() // the bar below the map has just appeared
    map.fitBounds(bounds, { padding: { top: 72, bottom: 48, left: 80, right: 80 }, duration: 900 })
  }, [map, plan])

  useEffect(() => {
    if (!map || !plan || !trip) return
    const markers = plan.routes.map((route) => {
      const others = plan.routes.filter((other) => other !== route)
      const badge = document.createElement('button')
      badge.className = route.id === selected ? 'route-badge chosen' : 'route-badge'
      const worst = document.createElement('span')
      worst.className = 'worst'
      worst.style.setProperty('--risk', LEVELS[route.worst].color)
      worst.textContent = LEVELS[route.worst].label
      const rank = document.createElement('b')
      rank.textContent = String(route.rank)
      badge.append(rank, duration(route.seconds), worst)
      badge.title = `Route ${route.rank}: ${routeName(route)}, ${whole(route.miles)} miles`
      badge.onclick = (event) => {
        event.stopPropagation()
        actions.current.onSelect(route.id)
      }
      return new Marker({ element: badge }).setLngLat(clearSpot(route, others)).addTo(map)
    })
    for (const place of [trip.origin, trip.destination]) {
      const pin = document.createElement('div')
      pin.className = 'end-pin'
      pin.textContent = place.label.split(',').slice(0, 2).join(',')
      markers.push(new Marker({ element: pin, anchor: 'bottom', offset: [0, -16] }).setLngLat(place).addTo(map))
    }
    return () => markers.forEach((marker) => marker.remove())
  }, [map, plan, trip, selected])

  useEffect(() => {
    if (!map || !corridor) return
    const heat = new HeatOverlay(map, corridor, map.getLayer('route-edges') ? 'route-edges' : firstLabel(map))
    overlay.current = heat
    return () => {
      overlay.current = null
      heat.remove()
    }
  }, [map, corridor])

  useEffect(() => overlay.current?.setMeasure(measure), [map, corridor, measure])
  useEffect(() => overlay.current?.setVisible(heatVisible), [map, corridor, heatVisible])
  useEffect(() => overlay.current?.setHour(hour, glide), [map, corridor, hour, glide])

  const route = plan?.routes.find(({ id }) => id === selected) ?? null
  const truck = props.truckAt === null ? null : (route?.checkpoints[props.truckAt] ?? null)
  useEffect(() => {
    if (map) showTruck(map, truck)
  }, [map, truck])

  const point = checkpoint === null ? null : (route?.checkpoints[checkpoint] ?? null)
  useEffect(() => {
    if (!map || !point) return
    const popup = new Popup({ maxWidth: '280px', offset: 14, focusAfterOpen: false })
      .setLngLat([point.lon, point.lat])
      .setDOMContent(popupBox)
      .addTo(map)
    const closed = () => actions.current.onCheckpoint(null)
    popup.on('close', closed)
    if (!map.getBounds().contains([point.lon, point.lat])) {
      map.easeTo({ center: [point.lon, point.lat] })
    }
    return () => {
      popup.off('close', closed)
      popup.remove()
    }
  }, [map, point, popupBox])

  return (
    <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
      <Box ref={box} role="region" aria-label="Map of the routes" sx={{ height: '100%' }} />
      {tilesFailed && (
        <Alert severity="warning" sx={{ position: 'absolute', top: 12, left: 12 }}>
          The background map isn't loading. Reload the page to try again.
        </Alert>
      )}
      {point && createPortal(<CheckpointDetails point={point} />, popupBox)}
    </Box>
  )
}
