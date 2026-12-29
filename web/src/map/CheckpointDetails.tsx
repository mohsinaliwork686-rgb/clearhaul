import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import type { Checkpoint } from '../api'
import { dayTime, inches, whole } from '../format'
import { riskReason } from '../risk'
import { RiskChip } from '../results/RiskChip'

/** What opens when a checkpoint is picked on the map or in the list. */
export function CheckpointDetails({ point }: { point: Checkpoint }) {
  const gusts = point.gust_mph > point.wind_mph + 1 ? `, gusts ${whole(point.gust_mph)}` : ''
  const rows = [
    ['Wind', `${whole(point.wind_mph)} mph${gusts}`],
    ['Rain', `${inches(point.rain_in_hr)} in/hr`],
    ['Snow', `${inches(point.snow_in_hr)} in/hr`],
  ]
  return (
    <Box sx={{ color: 'text.primary', minWidth: 200 }}>
      <Typography variant="h3" component="p" sx={{ pr: 2 }}>
        Mile {whole(point.mile)}
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
        Truck arrives {dayTime(point.arrives_unix, point.utc_offset)}, local time
      </Typography>
      <RiskChip risk={point.risk} />
      <Box
        component="dl"
        sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.25, my: 1 }}
      >
        {rows.map(([name, value]) => (
          <Box key={name} sx={{ display: 'contents' }}>
            <Typography component="dt" variant="body2" sx={{ color: 'text.secondary' }}>
              {name}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 600 }}>
              {value}
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.4 }}>
        {riskReason(point)}
      </Typography>
    </Box>
  )
}
