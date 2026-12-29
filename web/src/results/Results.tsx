import { memo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import type { Plan } from '../api'
import { routeName } from '../format'
import { RouteCard } from './RouteCard'

interface Props {
  plan: Plan
  selected: string
  onSelect: (route: string) => void
  checkpoint: number | null
  onCheckpoint: (index: number) => void
}

/** Remembered, so moving the weather slider doesn't draw the route cards again. */
export const Results = memo(function Results(props: Props) {
  const { plan, selected, onSelect, checkpoint, onCheckpoint } = props
  const [listOpen, setListOpen] = useState(false)
  const best = plan.routes.find(({ id }) => id === plan.recommended)
  return (
    <Box component="section" aria-label="Routes" sx={{ display: 'grid', gap: 1.5 }}>
      {best ? (
        <Box>
          <Typography variant="h2">Take {routeName(best)}</Typography>
          <Typography variant="body2">{plan.reason}</Typography>
        </Box>
      ) : (
        <Alert severity="error">
          <strong>No route is safe at this time.</strong> {plan.reason}
        </Alert>
      )}
      {plan.routes.length < 3 && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {plan.routes.length === 1
            ? 'There is only one sensible truck route between these places.'
            : `There are only ${plan.routes.length} clearly different truck routes between these places.`}
        </Typography>
      )}
      {plan.routes.map((route) => (
        <RouteCard
          key={route.id}
          route={route}
          recommended={route.id === plan.recommended}
          selected={route.id === selected}
          onSelect={() => onSelect(route.id)}
          checkpoint={checkpoint}
          onCheckpoint={onCheckpoint}
          listOpen={listOpen}
          onToggleList={() => setListOpen(!listOpen)}
        />
      ))}
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Ranked by the fewest Severe miles, then the fewest High miles, the lowest average risk (0 is Low, 4
        is No travel) and the shortest time. A route with No travel miles always comes last.
      </Typography>
    </Box>
  )
})
