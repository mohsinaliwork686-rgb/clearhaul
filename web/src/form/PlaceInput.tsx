import { useEffect, useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import TextField from '@mui/material/TextField'
import { searchPlaces, type Place } from '../api'

interface Props {
  label: string
  value: Place | null
  onChange: (place: Place | null) => void
  error: string | undefined
}

/** Finds US cities as you type. A street address or a ZIP code works too. */
export function PlaceInput({ label, value, onChange, error }: Props) {
  const [text, setText] = useState(value?.label ?? '')
  const [options, setOptions] = useState<Place[]>([])
  const [searching, setSearching] = useState(false)
  const [problem, setProblem] = useState('')
  const query = text.trim()
  const settled = query === value?.label || query.length < 2

  useEffect(() => {
    if (settled) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      setSearching(true)
      setProblem('')
      try {
        setOptions(await searchPlaces(query, signal))
      } catch (failure) {
        if (!signal.aborted) {
          setOptions([])
          setProblem((failure as Error).message)
        }
      }
      if (!signal.aborted) setSearching(false)
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, settled])

  return (
    <Autocomplete
      fullWidth
      size="small"
      autoHighlight
      autoSelect
      value={value}
      onChange={(_, place) => onChange(place)}
      inputValue={text}
      onInputChange={(_, next) => setText(next)}
      options={settled ? [] : options}
      filterOptions={(all) => all}
      getOptionLabel={(place) => place.label}
      getOptionKey={(place) => `${place.lat},${place.lon}`}
      isOptionEqualToValue={(a, b) => a.lat === b.lat && a.lon === b.lon}
      loading={searching}
      loadingText="Searching…"
      noOptionsText={
        problem || (settled ? 'Type a US city, address or ZIP code' : 'No match in the US')
      }
      popupIcon={null}
      renderInput={(params) => (
        <TextField {...params} label={label} error={Boolean(error)} helperText={error} />
      )}
    />
  )
}
