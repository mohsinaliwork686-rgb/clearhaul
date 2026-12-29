import Box from '@mui/material/Box'
import type { Route } from '../api'

const SHIELDS = {
  interstate: { bgcolor: '#1b4f91', color: '#fff', borderColor: '#1b4f91', borderTopColor: '#b8232f' },
  other: { bgcolor: '#fff', color: '#1d2733', borderColor: '#1d2733', borderTopColor: '#1d2733' },
}

/** The main roads as small road signs. */
export function RouteName({ route }: { route: Route }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}>
      {route.roads.map((road) => (
        <Box
          key={road}
          component="span"
          sx={{
            px: 1,
            pt: '3px',
            pb: '1px',
            border: '1.5px solid',
            borderTopWidth: 4,
            borderRadius: '5px 5px 8px 8px',
            fontSize: '0.9375rem',
            fontWeight: 700,
            lineHeight: 1.25,
            whiteSpace: 'nowrap',
            ...(road.startsWith('I-') ? SHIELDS.interstate : SHIELDS.other),
          }}
        >
          {road}
        </Box>
      ))}
      <Box component="span" sx={{ fontSize: '0.875rem' }}>
        {route.side && `${route.side} way`}
      </Box>
    </Box>
  )
}
