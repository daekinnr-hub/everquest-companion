// motes/MoteConvert.tsx — two of a grade into one of the next, at the Constructed Potential: the most of each grade the
// player's own can make, what is left over, what the points become, and how many it takes to make one.

import { useState, type JSX } from 'react'
import { Box, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import { condenseAll, condensePoints, CONDENSE_TOP, MOTE_GRADES, type MoteFamily, type MoteTable } from '@shared/moteCalc'
import { clearCounts, heldCounts, MOTE_COUNT_MAX, type HeldCounts } from '@shared/moteCalcState'
import { gradeCount } from '@shared/moteCalcText'
import DraftNumberField from '../../../components/DraftNumberField'
import { FilterChip } from '../../../components/FilterChip'
import { FamilyToggle, HeldBox, HeldFrom, wholeUpTo } from './MoteHoldings'
import { setMoteCalc, useMoteCalc, useMoteFeed } from './moteStore'

const num = (n: number): string => n.toLocaleString('en-US')
const BIG_SX = { color: 'primary.main', fontWeight: 700 } as const

function MakeTable({ held, stop, setStop }: { held: HeldCounts; stop: number; setStop: (g: number) => void }): JSX.Element {
  const feed = useMoteFeed()
  const { fam } = useMoteCalc()
  return (
    <Table size="small" sx={{ '& td, & th': { px: 1 } }}>
      <TableHead>
        <TableRow>
          <TableCell>Grade</TableCell>
          <TableCell align="right">You hold</TableCell>
          <TableCell align="right">Most you can make</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {MOTE_GRADES.map((g, i) => (
          <TableRow key={g}>
            <TableCell>{g}</TableCell>
            <TableCell align="right">
              <HeldBox key={fam} grade={i} held={held} feed={feed} />
            </TableCell>
            <TableCell align="right" data-testid={`mote-make-${String(i)}`}>
              {i > CONDENSE_TOP ? (
                num(held.counts[i])
              ) : (
                <FilterChip label={num(condenseAll(held.counts, i).made)} on={stop === i} onChange={() => setStop(i)} title={`Condense everything up to ${g}`} testId={`mote-stop-${String(i)}`} />
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** What the pile's points are before and after. */
function PointsTable({ rows }: { rows: { item: boolean; before: number; after: number }[] }): JSX.Element {
  return (
    <Table size="small" sx={{ '& td, & th': { px: 1 } }}>
      <TableHead>
        <TableRow>
          <TableCell>Points they give</TableCell>
          <TableCell align="right">Before</TableCell>
          <TableCell align="right">After</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((p) => (
          <TableRow key={String(p.item)}>
            <TableCell>{p.item ? 'On items' : 'On spells and disciplines'}</TableCell>
            <TableCell align="right">{num(p.before)}</TableCell>
            <TableCell align="right" sx={{ color: p.after < p.before ? 'error.main' : undefined }}>
              {num(p.after)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** Everything up to the pressed grade condensed. */
function Condensed({ table, held, fam, stop }: { table: MoteTable; held: HeldCounts; fam: MoteFamily; stop: number }): JSX.Element {
  const r = condenseAll(held.counts, stop)
  const left = r.left.flatMap((n, g) => (n > 0 ? [MOTE_GRADES[g]] : []))
  const rows = [true, false].map((item) => ({ item, ...condensePoints(table, { item, fam }, held.counts, stop) }))
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="mote-condensed">
      <Typography variant="subtitle2">{`Condense everything up to ${MOTE_GRADES[stop]}`}</Typography>
      <Typography variant="h6" component="div" sx={BIG_SX} data-testid="mote-condensed-made">
        {gradeCount(r.made, fam, stop)}
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {left.length > 0 ? `Left over, 1 of each: ${left.join(', ')}` : 'Nothing left over'}
      </Typography>
      <PointsTable rows={rows} />
      {rows[0].after < rows[0].before && (
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.75 }}>
          Condensing loses item points. Do it only when the small ones no longer work on your item.
        </Typography>
      )}
    </Paper>
  )
}

function GradeSelect({ label, value, to, onPick, testId }: { label: string; value: number; to: number; onPick: (g: number) => void; testId: string }): JSX.Element {
  return (
    <TextField select size="small" label={label} value={value} onChange={(e) => onPick(Number(e.target.value))} sx={{ width: 140 }} data-testid={testId}>
      {MOTE_GRADES.slice(0, to + 1).map((g, i) => (
        <MenuItem key={g} value={i}>
          {g}
        </MenuItem>
      ))}
    </TextField>
  )
}

const atLeastOne = (text: string): number | undefined => {
  const n = wholeUpTo(MOTE_COUNT_MAX)(text)
  return n === 0 ? undefined : n
}

/** To make N of one grade from another. */
function HowMany({ fam }: { fam: MoteFamily }): JSX.Element {
  const [n, setN] = useState(1)
  const [to, setTo] = useState(5)
  const [from, setFrom] = useState(4)
  const trades = to - from
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="mote-how-many">
      <Typography variant="subtitle2">How many do I need?</Typography>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1.25 }}>
        <DraftNumberField
          size="small"
          label="To make"
          value={n}
          delayMs={200}
          parse={atLeastOne}
          onCommit={setN}
          slotProps={{ htmlInput: { min: 1, inputMode: 'numeric' } }}
          sx={{ width: 90 }}
        />
        <GradeSelect label="of" value={to} to={CONDENSE_TOP} onPick={setTo} testId="mote-how-to" />
        <GradeSelect label="from" value={from} to={CONDENSE_TOP - 1} onPick={setFrom} testId="mote-how-from" />
      </Stack>
      {trades <= 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
          Pick a lower grade to make it from.
        </Typography>
      ) : (
        <>
          <Typography variant="h6" component="div" sx={{ ...BIG_SX, mt: 1 }} data-testid="mote-how-answer">
            {gradeCount(n * 2 ** trades, fam, from)}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {trades === 1 ? 'Two into one, once' : `Two into one, ${String(trades)} times over`}
          </Typography>
        </>
      )}
    </Paper>
  )
}

export function MoteConvert({ table }: { table: MoteTable }): JSX.Element {
  const s = useMoteCalc()
  const feed = useMoteFeed()
  const held = heldCounts(s, feed)
  const [stop, setStop] = useState(CONDENSE_TOP)
  return (
    <Box sx={{ display: 'grid', gap: 1.5, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' } }} data-testid="mote-convert">
      <Paper variant="outlined" sx={{ p: 1.5 }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <FamilyToggle />
            <Button size="small" onClick={() => setMoteCalc((now) => clearCounts(now, feed))} data-testid="mote-clear">
              All to 0
            </Button>
          </Stack>
          <HeldFrom held={held} feed={feed} />
          <MakeTable held={held} stop={stop} setStop={setStop} />
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            The Constructed Potential turns two of a grade into one of the next, up to Ascendant. Press a number to see what is left over.
          </Typography>
        </Stack>
      </Paper>
      <Stack spacing={1.5}>
        <Condensed table={table} held={held} fam={s.fam} stop={stop} />
        <HowMany fam={s.fam} />
      </Stack>
    </Box>
  )
}
