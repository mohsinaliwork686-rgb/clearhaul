import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Slider from '@mui/material/Slider'
import Switch from '@mui/material/Switch'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import Pause from '@mui/icons-material/Pause'
import PlayArrow from '@mui/icons-material/PlayArrow'
import type { Corridor, Measure, Route } from '../api'
import { dateTime, whole } from '../format'
import { LEVELS, MEASURES } from '../risk'

const PLAY_STEP = 650 // milliseconds for one hour while playing

export interface HeatView {
  measure: Measure
  visible: boolean
  hour: number
  glide: number
}

interface Props {
  corridor: Corridor | null
  error: string | null
  onRetry: () => void
  view: HeatView
  onChange: (part: Partial<HeatView>) => void
  route: Route
  truckAt: number
}

/** The 48 hours after departure: what to show, when, and what the colours mean. */
export function HeatControls({ corridor, error, onRetry, view, onChange, route, truckAt }: Props) {
  const [playing, setPlaying] = useState(false)
  const { hour, measure, visible } = view
  const last = corridor?.hours ?? 48

  const now = useRef(hour)
  useEffect(() => {
    now.current = hour
  }, [hour])
  useEffect(() => {
    if (!playing) return
    const advance = () => {
      const next = now.current >= last ? 0 : now.current + 1
      onChange({ hour: next, glide: next === 0 || calm() ? 0 : PLAY_STEP })
    }
    advance()
    const timer = setInterval(advance, PLAY_STEP)
    return () => clearInterval(timer)
  }, [playing, last, onChange])

  if (error) {
    return (
      <Alert
        severity="warning"
        action={
          <Button color="inherit" size="small" onClick={onRetry}>
            Try again
          </Button>
        }
        sx={{ borderRadius: 0 }}
      >
        The weather map didn't load. {error}
      </Alert>
    )
  }

  const { utc_offset } = route.checkpoints[0]
  const start = route.checkpoints[0].arrives_unix
  const arrived = start + hour * 3600 > start + route.seconds
  const truck = arrived
    ? 'The truck has arrived by then'
    : `Truck near mile ${whole(route.checkpoints[truckAt].mile)}, ringed on the map`

  return (
    <Box sx={{ position: 'relative', bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider' }}>
      {!corridor && (
        <LinearProgress aria-label="Loading the weather map" sx={{ position: 'absolute', inset: '0 0 auto' }} />
      )}
      <Box sx={{ px: 2, pt: 1.5, pb: 0.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, rowGap: 1 }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            color="primary"
            aria-label="What the weather map shows"
            disabled={!corridor || !visible}
            value={measure}
            onChange={(_, next) => next && onChange({ measure: next })}
          >
            {(Object.keys(MEASURES) as Measure[]).map((key) => (
              <ToggleButton key={key} value={key} sx={{ px: 1.5, py: 0.5 }}>
                {MEASURES[key].label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Legend corridor={corridor} measure={measure} />
          <Box component="label" sx={{ display: 'flex', alignItems: 'center', ml: 'auto', fontSize: '0.875rem' }}>
            Show weather
            <Switch
              size="small"
              checked={visible}
              onChange={(_, next) => onChange({ visible: next })}
              sx={{ ml: 0.5 }}
            />
          </Box>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 0.5 }}>
          <IconButton
            aria-label={playing ? 'Pause' : 'Play the 48 hours'}
            disabled={!corridor || !visible}
            onClick={() => setPlaying(!playing)}
            sx={{ bgcolor: 'primary.main', color: '#fff', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            {playing ? <Pause /> : <PlayArrow />}
          </IconButton>
          <Slider
            aria-label="Hours after departure"
            disabled={!corridor || !visible}
            min={0}
            max={last}
            step={1}
            value={hour}
            onChange={(_, next) => {
              setPlaying(false)
              onChange({ hour: next as number, glide: calm() ? 0 : 160 })
            }}
            marks={[0, 12, 24, 36, 48].map((value) => ({ value, label: value ? `+${value} h` : 'Departure' }))}
            valueLabelDisplay="off"
            getAriaValueText={(value) => `${value} hours after departure`}
            sx={{ mx: '28px', '& .MuiSlider-markLabel': { fontSize: '0.75rem' } }}
          />
        </Box>
        <Typography variant="body2" sx={{ mt: -0.5, pb: 0.75 }} aria-live={playing ? 'off' : 'polite'}>
          <strong>{dateTime(start + hour * 3600, utc_offset)}</strong> at the origin
          {hour > 0 && `, ${hour} h after departure`}.{' '}
          <Box component="span" sx={{ color: 'text.secondary' }}>
            {truck}.
          </Box>
        </Typography>
      </Box>
    </Box>
  )
}

function Legend({ corridor, measure }: { corridor: Corridor | null; measure: Measure }) {
  const starts = measure === 'risk' ? null : corridor?.level_starts[measure]
  const { unit } = MEASURES[measure]
  // A heavy load can leave a wind level empty; it has no colour on the map either.
  const levels = LEVELS.map((level, n) => ({ ...level, from: n && starts ? starts[n - 1] : 0, n })).filter(
    ({ from, n }) => !starts || n === 4 || from !== starts[n],
  )
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.25, fontSize: '0.8125rem' }}>
      {levels.map(({ label, color, from, n }) => (
        <Box key={label} component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
          <Box component="span" sx={{ width: 12, height: 12, borderRadius: '3px', bgcolor: color }} />
          {label}
          {starts && n > 0 && (
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {from}+
            </Box>
          )}
        </Box>
      ))}
      {unit && <Box sx={{ color: 'text.secondary' }}>{unit}</Box>}
    </Box>
  )
}

function calm(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
