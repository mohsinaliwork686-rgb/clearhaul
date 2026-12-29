import Box from '@mui/material/Box'
import type { Route } from '../api'
import { whole } from '../format'
import { LEVELS } from '../risk'

/** The road from start to end as a straight strip, coloured by the risk at each stretch. */
export function RiskStrip({ route }: { route: Route }) {
  const parts = route.risk_miles
    .map((miles, level) => ({ miles, ...LEVELS[level] }))
    .filter(({ miles }) => miles > 0)
    .reverse()
  return (
    <Box>
      <Box
        aria-hidden
        sx={{ display: 'flex', height: 12, borderRadius: 1, overflow: 'hidden', bgcolor: 'divider' }}
      >
        {route.stretches.map((stretch) => (
          <Box
            key={stretch.from_mile}
            title={`Mile ${whole(stretch.from_mile)} to ${whole(stretch.to_mile)}: ${LEVELS[stretch.risk].label}`}
            sx={{
              width: `${((stretch.to_mile - stretch.from_mile) / route.miles) * 100}%`,
              bgcolor: LEVELS[stretch.risk].color,
            }}
          />
        ))}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5, mt: 0.75, fontSize: '0.8125rem' }}>
        {parts.map(({ label, color, miles }) => (
          <Box key={label} component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
            <Box component="span" sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: color }} />
            {label} {whole(miles)} mi
          </Box>
        ))}
      </Box>
    </Box>
  )
}
