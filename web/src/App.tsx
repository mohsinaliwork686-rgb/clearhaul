import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import type { Route, Trip } from './api'
import { TripForm } from './form/TripForm'
import { examples } from './form/draft'
import { localDateTime, whole } from './format'
import { HeatControls, type HeatView } from './map/HeatControls'
import { Results } from './results/Results'
import { usePlan } from './usePlan'

const TripMap = lazy(() => import('./map/TripMap'))
const FIRST_VIEW: HeatView = { measure: 'risk', visible: true, hour: 0, glide: 0 }

export default function App() {
  const wide = useMediaQuery(useTheme().breakpoints.up('md'))
  const { trip, plan, corridor, loading, waiting, error, corridorError, findRoutes, retryCorridor } =
    usePlan()
  const [editing, setEditing] = useState(true)
  const [picked, setPicked] = useState<string | null>(null)
  const [checkpoint, setCheckpoint] = useState<number | null>(null)
  const [view, setView] = useState(FIRST_VIEW)
  const suggestions = useMemo(() => examples(), [])

  const route = plan?.routes.find(({ id }) => id === picked) ?? plan?.routes[0] ?? null
  const truckAt = route ? nearest(route, view.hour) : null
  const selectRoute = useCallback((id: string) => {
    setPicked(id)
    setCheckpoint(null)
  }, [])
  const changeView = useCallback(
    (part: Partial<HeatView>) => setView((before) => ({ ...before, ...part })),
    [],
  )

  const compare = (next: Trip) => {
    setPicked(null)
    setCheckpoint(null)
    setView((before) => ({ ...before, hour: 0, glide: 0 }))
    setEditing(false)
    void findRoutes(next)
  }

  const results = (
    <>
      {loading && (
        <Box role="status" sx={{ py: 1 }}>
          <LinearProgress sx={{ mb: 1.5, borderRadius: 1 }} />
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {waiting
              ? `The free weather service has reached its limit for this minute. Trying again in ${waiting} s.`
              : 'Finding truck routes and the weather along them. This usually takes 5 to 15 seconds.'}
          </Typography>
        </Box>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {plan && route && (
        <Results
          plan={plan}
          selected={route.id}
          onSelect={selectRoute}
          checkpoint={checkpoint}
          onCheckpoint={setCheckpoint}
        />
      )}
    </>
  )

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '430px minmax(0, 1fr)' },
        height: { md: '100dvh' },
      }}
    >
      <Box
        component="aside"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          p: 2,
          overflowY: { md: 'auto' },
          borderRight: { md: 1 },
          borderColor: { md: 'divider' },
        }}
      >
        <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box component="img" src="/favicon.svg" alt="" sx={{ width: 36, height: 36 }} />
          <Box>
            <Typography variant="h1" sx={{ lineHeight: 1.1, pt: '3px' }}>
              Clearhaul
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Truck routes planned around the weather
            </Typography>
          </Box>
        </Box>
        {editing || !trip || error ? (
          <>
            <TripForm key={trip ? 'again' : 'first'} trip={trip} busy={loading} onSubmit={compare} />
            {!plan && !loading && !error && (
              <Box>
                <Typography variant="body2" sx={{ color: 'text.secondary', mb: 0.5 }}>
                  Or try one of these for tomorrow at 8 AM
                </Typography>
                {suggestions.map((example) => (
                  <Button
                    key={example.origin.label}
                    fullWidth
                    onClick={() => compare(example)}
                    sx={{ justifyContent: 'space-between', px: 1 }}
                  >
                    <span>
                      {example.origin.label} to {example.destination.label}
                    </span>
                    <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                      {whole(example.loadLb)} lb
                    </Box>
                  </Button>
                ))}
              </Box>
            )}
          </>
        ) : (
          <TripSummary trip={trip} onEdit={() => setEditing(true)} />
        )}
        {wide && results}
      </Box>

      <Box
        component="main"
        sx={{ display: 'flex', flexDirection: 'column', height: { xs: plan ? '82dvh' : '50dvh', md: 'auto' }, minHeight: 0 }}
      >
        <Suspense fallback={<Box sx={{ flex: 1, bgcolor: '#e9edf0' }} />}>
          <TripMap
            trip={trip}
            plan={plan}
            selected={route?.id ?? null}
            onSelect={selectRoute}
            checkpoint={checkpoint}
            onCheckpoint={setCheckpoint}
            corridor={corridor}
            measure={view.measure}
            heatVisible={view.visible}
            hour={view.hour}
            glide={view.glide}
            truckAt={corridor && view.visible ? truckAt : null}
          />
        </Suspense>
        {route && truckAt !== null && (
          <HeatControls
            key={plan!.departs_unix}
            corridor={corridor}
            error={corridorError}
            onRetry={retryCorridor}
            view={view}
            onChange={changeView}
            route={route}
            truckAt={truckAt}
          />
        )}
      </Box>
      {!wide && <Box sx={{ display: 'grid', gap: 2, p: 2 }}>{results}</Box>}
    </Box>
  )
}

function TripSummary({ trip, onEdit }: { trip: Trip; onEdit: () => void }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'start', gap: 1 }}>
      <Box sx={{ flex: 1 }}>
        <Typography variant="h2">
          {trip.origin.label} to {trip.destination.label}
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Leaves {localDateTime(trip.departs)}. {whole(trip.loadLb)} lb, checked every {trip.every} miles.
        </Typography>
      </Box>
      <Button size="small" variant="outlined" onClick={onEdit}>
        Change
      </Button>
    </Box>
  )
}

/** The checkpoint the truck is closest to, some hours after departure. */
function nearest({ checkpoints }: Route, hour: number): number {
  const at = checkpoints[0].arrives_unix + hour * 3600
  let best = 0
  checkpoints.forEach(({ arrives_unix }, index) => {
    if (Math.abs(arrives_unix - at) < Math.abs(checkpoints[best].arrives_unix - at)) best = index
  })
  return best
}
