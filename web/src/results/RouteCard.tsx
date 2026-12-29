import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import type { Route } from '../api'
import { dayTime, duration, whole } from '../format'
import { CheckpointTable } from './CheckpointTable'
import { RiskStrip } from './RiskStrip'
import { RouteName } from './RouteName'

interface Props {
  route: Route
  recommended: boolean
  selected: boolean
  onSelect: () => void
  checkpoint: number | null
  onCheckpoint: (index: number) => void
  listOpen: boolean
  onToggleList: () => void
}

export function RouteCard(props: Props) {
  const { route, recommended, selected, onSelect, checkpoint, onCheckpoint, listOpen, onToggleList } =
    props
  const end = route.checkpoints[route.checkpoints.length - 1]
  const facts = [
    ['Drive time', duration(route.seconds)],
    ['Distance', `${whole(route.miles)} mi`],
    ['Arrives', dayTime(end.arrives_unix, end.utc_offset)],
    ['Average risk', route.average_risk.toFixed(2)],
  ]
  return (
    <Box
      component="article"
      sx={{
        bgcolor: 'background.paper',
        border: 2,
        borderColor: selected ? 'primary.main' : 'divider',
        borderRadius: 1,
        overflow: 'hidden',
      }}
    >
      <ButtonBase
        onClick={onSelect}
        aria-pressed={selected}
        sx={{
          display: 'block',
          width: '100%',
          p: 1.75,
          pb: selected ? 0.75 : 1.75,
          textAlign: 'left',
          font: 'inherit',
          '&:focus-visible': { bgcolor: 'action.focus' },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 }}>
          <Typography
            component="span"
            sx={{ fontSize: '1.25rem', fontWeight: 800, lineHeight: 1, pt: '4px', minWidth: 16 }}
          >
            {route.rank}
          </Typography>
          <Box sx={{ flex: 1 }}>
            <RouteName route={route} />
          </Box>
          {recommended && (
            <Typography component="span" sx={{ fontSize: '0.875rem', fontWeight: 700, color: '#1c7040' }}>
              Recommended
            </Typography>
          )}
        </Box>
        <Box
          component="dl"
          sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, auto)', gap: 1, m: 0, mb: 1.25 }}
        >
          {facts.map(([name, value]) => (
            <Box key={name}>
              <Typography component="dt" variant="caption" sx={{ color: 'text.secondary' }}>
                {name}
              </Typography>
              <Typography component="dd" sx={{ m: 0, fontWeight: 700, fontSize: '0.9375rem' }}>
                {value}
              </Typography>
            </Box>
          ))}
        </Box>
        <RiskStrip route={route} />
      </ButtonBase>
      {selected && (
        <Box sx={{ px: 1.75, pb: 1 }}>
          {listOpen && (
            <CheckpointTable checkpoints={route.checkpoints} open={checkpoint} onOpen={onCheckpoint} />
          )}
          <Button size="small" onClick={onToggleList} aria-expanded={listOpen} sx={{ ml: -0.75, mt: 0.5 }}>
            {listOpen ? 'Hide checkpoints' : `Show all ${route.checkpoints.length} checkpoints`}
          </Button>
        </Box>
      )}
    </Box>
  )
}
