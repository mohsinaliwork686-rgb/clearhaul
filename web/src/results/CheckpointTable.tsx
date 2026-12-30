import { useEffect, useRef } from 'react'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import type { Checkpoint } from '../api'
import { dayTime, whole } from '../format'
import { RiskChip } from './RiskChip'

interface Props {
  checkpoints: Checkpoint[]
  open: number | null
  onOpen: (index: number) => void
}

export function CheckpointTable({ checkpoints, open, onOpen }: Props) {
  const openRow = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    openRow.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  return (
    <TableContainer sx={{ maxHeight: 320, border: 1, borderColor: 'divider', borderRadius: 1 }}>
      <Table
        size="small"
        stickyHeader
        sx={{
          '& td, & th': { px: '3px', whiteSpace: 'nowrap', fontSize: '0.8125rem' },
          '& th': { fontWeight: 700, whiteSpace: 'normal', lineHeight: 1.25 },
          '& td > span': { px: 0.75, fontSize: '0.75rem' },
        }}
      >
        <TableHead>
          <TableRow>
            <TableCell align="right">Mile</TableCell>
            <TableCell>Arrives</TableCell>
            <TableCell align="right">Wind, mph</TableCell>
            <TableCell align="right">Rain, in/hr</TableCell>
            <TableCell align="right">Snow, in/hr</TableCell>
            <TableCell>Risk</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {checkpoints.map((point, index) => (
            <TableRow
              key={point.mile}
              ref={index === open ? openRow : undefined}
              hover
              selected={index === open}
              tabIndex={0}
              onClick={() => onOpen(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onOpen(index)
                }
              }}
              sx={{ cursor: 'pointer' }}
            >
              <TableCell align="right">{whole(point.mile)}</TableCell>
              <TableCell>{dayTime(point.arrives_unix, point.utc_offset)}</TableCell>
              <TableCell align="right">{point.wind_mph}</TableCell>
              <TableCell align="right">{point.rain_in_hr}</TableCell>
              <TableCell align="right">{point.snow_in_hr}</TableCell>
              <TableCell>
                <RiskChip risk={point.risk} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
