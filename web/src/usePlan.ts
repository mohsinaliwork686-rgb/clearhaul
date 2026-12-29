import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, corridorWeather, planTrip, type Corridor, type Plan, type Trip } from './api'

interface State {
  trip: Trip | null
  plan: Plan | null
  corridor: Corridor | null
  loading: boolean
  /** Seconds left before the next try, when the free weather service is at its limit. */
  waiting: number | null
  error: string | null
  corridorError: string | null
}

const EMPTY: State = {
  trip: null,
  plan: null,
  corridor: null,
  loading: false,
  waiting: null,
  error: null,
  corridorError: null,
}

/** Plans a trip, then loads the heatmap for it. A new trip cancels the one before. */
export function usePlan() {
  const [state, setState] = useState(EMPTY)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  const start = useCallback(() => {
    running.current?.abort()
    running.current = new AbortController()
    const { signal } = running.current
    const change = (part: Partial<State>) => {
      if (!signal.aborted) setState((before) => ({ ...before, ...part }))
    }
    return { signal, change }
  }, [])

  const loadCorridor = useCallback(
    async (plan: Plan, signal: AbortSignal, change: (part: Partial<State>) => void) => {
      change({ corridorError: null })
      try {
        const load = () => corridorWeather(plan, signal)
        change({ corridor: await patiently(load, signal, (waiting) => change({ waiting })) })
      } catch (error) {
        change({ corridorError: messageOf(error) })
      }
    },
    [],
  )

  const findRoutes = useCallback(
    async (trip: Trip) => {
      const { signal, change } = start()
      setState({ ...EMPTY, trip, loading: true })
      try {
        const load = () => planTrip(trip, signal)
        const plan = await patiently(load, signal, (waiting) => change({ waiting }))
        change({ plan, loading: false })
        await loadCorridor(plan, signal, change)
      } catch (error) {
        change({ error: messageOf(error), loading: false })
      }
    },
    [start, loadCorridor],
  )

  const retryCorridor = useCallback(() => {
    if (!state.plan) return
    const { signal, change } = start()
    void loadCorridor(state.plan, signal, change)
  }, [state.plan, start, loadCorridor])

  return { ...state, findRoutes, retryCorridor }
}

/** When the server says how long to wait, count down and try once more. */
async function patiently<T>(
  load: () => Promise<T>,
  signal: AbortSignal,
  onWait: (seconds: number | null) => void,
): Promise<T> {
  try {
    return await load()
  } catch (error) {
    if (!(error instanceof ApiError) || !error.retryAfter) throw error
    for (let left = error.retryAfter; left > 0; left--) {
      onWait(left)
      await new Promise((done) => setTimeout(done, 1000))
      signal.throwIfAborted()
    }
    onWait(null)
    return load()
  }
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
}
