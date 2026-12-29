import { useState, type FormEvent } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import SwapVert from '@mui/icons-material/SwapVert'
import type { Trip } from '../api'
import { clockIn } from '../format'
import { DAYS_AHEAD, MAX_LOAD, STEPS, blankTrip, check, type Draft } from './draft'
import { PlaceInput } from './PlaceInput'

interface Props {
  trip: Trip | null
  busy: boolean
  onSubmit: (trip: Trip) => void
}

export function TripForm({ trip, busy, onSubmit }: Props) {
  const [draft, setDraft] = useState<Draft>(() =>
    trip ? { ...trip, loadLb: String(trip.loadLb) } : blankTrip(),
  )
  const [checked, setChecked] = useState(false)
  const change = (part: Partial<Draft>) => setDraft((before) => ({ ...before, ...part }))
  const { errors, ready } = check(draft)
  const shown = checked ? errors : {}
  const zone = draft.origin?.timezone ?? 'America/Chicago'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setChecked(true)
    if (ready) onSubmit(ready)
  }

  return (
    <Box component="form" noValidate onSubmit={submit} sx={{ display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Box sx={{ display: 'grid', gap: 1.5, flex: 1 }}>
          <PlaceInput
            label="Origin"
            value={draft.origin}
            onChange={(origin) => change({ origin })}
            error={shown.origin}
          />
          <PlaceInput
            label="Destination"
            value={draft.destination}
            onChange={(destination) => change({ destination })}
            error={shown.destination}
          />
        </Box>
        <IconButton
          aria-label="Swap origin and destination"
          onClick={() => change({ origin: draft.destination, destination: draft.origin })}
        >
          <SwapVert />
        </IconButton>
      </Box>
      <TextField
        size="small"
        type="datetime-local"
        label="Departure"
        value={draft.departs}
        onChange={(event) => change({ departs: event.target.value })}
        error={Boolean(shown.departs)}
        helperText={shown.departs ?? 'Local time at the origin'}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: { min: clockIn(zone), max: clockIn(zone, DAYS_AHEAD * 24) },
        }}
      />
      <TextField
        size="small"
        type="number"
        label="Load weight"
        value={draft.loadLb}
        onChange={(event) => change({ loadLb: event.target.value })}
        error={Boolean(shown.loadLb)}
        helperText={shown.loadLb ?? loadRule(Number(draft.loadLb))}
        slotProps={{
          input: { endAdornment: <InputAdornment position="end">lb</InputAdornment> },
          htmlInput: { min: 0, max: MAX_LOAD, step: 500, inputMode: 'numeric' },
        }}
      />
      <Box>
        <Typography id="every" variant="body2" sx={{ color: 'text.secondary', mb: 0.5 }}>
          Check the weather every
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          color="primary"
          aria-labelledby="every"
          value={draft.every}
          onChange={(_, every) => every && change({ every })}
        >
          {STEPS.map((miles) => (
            <ToggleButton key={miles} value={miles}>
              {miles} miles
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
      <Button type="submit" variant="contained" size="large" loading={busy} loadingPosition="start">
        {busy ? 'Comparing routes' : 'Compare routes'}
      </Button>
    </Box>
  )
}

function loadRule(pounds: number): string {
  if (pounds > 40_000) return 'Over 40,000 lb: Severe from 35 mph wind, No travel from 45 mph'
  if (pounds > 30_000) return 'Over 30,000 lb: No travel from 45 mph wind'
  return 'No travel from 55 mph wind, stricter above 30,000 lb'
}
