import Box from '@mui/material/Box'
import type { Risk } from '../api'
import { LEVELS } from '../risk'

export function RiskChip({ risk }: { risk: Risk }) {
  const { label, color, ink } = LEVELS[risk]
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        px: 1,
        pt: '3px',
        pb: '1px',
        borderRadius: 1,
        bgcolor: color,
        color: ink,
        fontSize: '0.8125rem',
        fontWeight: 700,
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </Box>
  )
}
