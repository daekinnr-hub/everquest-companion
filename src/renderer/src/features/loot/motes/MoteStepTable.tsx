// motes/MoteStepTable.tsx — the step table, one row a step (owner, 2026-12-16: "1 from +0->+1, 2 from +1 -> +2, 2 from
// +2 -> +3, 2 from +3 -> +4, 4 from +4 -> +5"): the points it takes, the grade used and how many, and what the player
// holds of it. The grade is a button: every grade that works on the step, with its own count.

import { useState, type JSX, type ReactNode } from 'react'
import { Button, Menu, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import { CONDENSE_TOP, countWith, gradeWorks, MOTE_GRADES, moteItemName, moteSteps, planHeld, stepKey, stepTotals, voidSavings, type CalcStep, type MoteQuery, type MoteStep, type MoteTable, type StepHeld } from '@shared/moteCalc'
import { heldCounts, moteQuery, type MoteCalcState } from '@shared/moteCalcState'
import { BEYOND_STEP, beyondNote, FAMILY_WORD, gradeList, halfNote, heldNotes, OR_VOID, plural, savingsText, stepName, VOID_NAME, VOID_STEP, voidCount, voidNote } from '@shared/moteCalcText'
import { FilterChip } from '../../../components/FilterChip'
import { FamilyToggle } from './MoteHoldings'
import { setMoteCalc, useMoteCalc, useMoteFeed } from './moteStore'

const num = (n: number): string => n.toLocaleString('en-US')
const COUNT_SX = { fontSize: 22, fontWeight: 700, lineHeight: 1.2, color: 'primary.main', fontVariantNumeric: 'tabular-nums' } as const

function Note({ children, tone = 'text.secondary' }: { children: ReactNode; tone?: string }): JSX.Element {
  return (
    <Typography variant="caption" component="div" sx={{ color: tone, lineHeight: 1.35 }}>
      {children}
    </Typography>
  )
}

/** The grade of one step, and the others that work there. */
function GradePick({ table, q, step }: { table: MoteTable; q: MoteQuery; step: MoteStep }): JSX.Element {
  const [at, setAt] = useState<HTMLElement | null>(null)
  const works = MOTE_GRADES.map((_g, i) => i).filter((g) => gradeWorks(table, q, g, step.from))
  const pick = (g: number): void => {
    setAt(null)
    setMoteCalc((s) => ({ ...s, picks: { ...s.picks, [step.from]: g } }))
  }
  return (
    <>
      <Button
        size="small"
        variant="outlined"
        color="inherit"
        endIcon={<ArrowDropDownIcon />}
        onClick={(e) => setAt(e.currentTarget)}
        aria-haspopup="menu"
        title={moteItemName(q.fam, step.grade)}
        data-testid={`mote-grade-${String(step.from)}`}
        sx={{ textTransform: 'none', py: 0.125 }}
      >
        {MOTE_GRADES[step.grade]}
      </Button>
      <Menu open={at !== null} anchorEl={at} onClose={() => setAt(null)}>
        {works.map((g) => (
          <MenuItem key={g} selected={g === step.grade} onClick={() => pick(g)} dense data-testid="mote-grade-choice" sx={{ justifyContent: 'space-between', gap: 3 }}>
            <span>{MOTE_GRADES[g]}</span>
            <b>{num(countWith(table, q, step, g))}</b>
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

/** What a mote row says under its grade. */
function stepNotes(q: MoteQuery, r: MoteStep, held: StepHeld | null): string[] {
  const out = [`${plural(r.each, 'point')} each, ${OR_VOID}`]
  if (r.covered > 0) out.push(`Spare copies cover ${num(r.covered)} of the points.`)
  if (held !== null) out.push(...heldNotes(r, held))
  if (!q.item && q.fam === 'm' && r.grade === 1) out.push('The wiki gives Minor two values on a spell, 1 and 2: 1 is counted here.')
  if (q.item && q.fam === 'm' && r.grade > CONDENSE_TOP) out.push(`Condensing stops at Ascendant, and two players' logs never show an Infinite dropping: use spare copies or a ${VOID_STEP}.`)
  return out
}

/** `held` null: no count is known, so nothing is called enough or short. */
function MoteCells({ table, q, r, held }: { table: MoteTable; q: MoteQuery; r: MoteStep; held: StepHeld | null }): JSX.Element {
  return (
    <>
      <TableCell>
        <GradePick table={table} q={q} step={r} />
        {stepNotes(q, r, held).map((t) => (
          <Note key={t}>{t}</Note>
        ))}
      </TableCell>
      <TableCell align="right" data-testid={`mote-count-${String(r.from)}`} sx={COUNT_SX}>
        {num(r.count)}
      </TableCell>
      <TableCell align="right" data-testid={`mote-have-${String(r.from)}`} sx={{ whiteSpace: 'nowrap' }}>
        {held === null ? (
          <Note>not read</Note>
        ) : (
          <>
            {num(held.have)}
            <Note tone={held.short > 0 ? 'error.main' : 'success.main'}>{held.short > 0 ? `short ${num(held.short)}` : 'enough'}</Note>
          </>
        )}
      </TableCell>
    </>
  )
}

type NoMoteStep = Exclude<CalcStep, MoteStep>

function plainWord(r: NoMoteStep): string {
  if (r.kind === 'copies') return 'Spare copies'
  return r.kind === 'void' ? VOID_NAME[r.by] : BEYOND_STEP
}

/** What a step no mote does says under its name. */
function plainNote(r: NoMoteStep, s: MoteCalcState, table: MoteTable, q: MoteQuery): string {
  if (r.kind === 'void') return voidNote(s.kind, r, voidSavings(table, q, [r]).takes)
  if (r.kind === 'beyond') return beyondNote(s.cur === r.from ? s.x : 0)
  return r.half === true ? halfNote(s.kind, null) : ''
}

/** A step no mote does: spare copies, a void mote, the Beyond fragment. */
function PlainCells({ r, s, table, q }: { r: NoMoteStep; s: MoteCalcState; table: MoteTable; q: MoteQuery }): JSX.Element {
  const copies = r.kind === 'copies'
  const note = plainNote(r, s, table, q)
  return (
    <>
      <TableCell>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {plainWord(r)}
        </Typography>
        {note !== '' && <Note>{note}</Note>}
      </TableCell>
      <TableCell align="right" sx={COUNT_SX}>
        {copies ? '' : '1'}
      </TableCell>
      <TableCell align="right">{copies && <Note tone="success.main">covered</Note>}</TableCell>
    </>
  )
}

/** What the mote counts rest on. */
function carryNote(s: MoteCalcState): string {
  if (s.kind === 'item') return 'Points left over count toward the next step. A grade works on an item up to its limit: Infinitesimal to +1, then one more for each grade.'
  return `Points left over count toward the next step. Any grade works at any level on a ${s.kind === 'disc' ? 'discipline' : 'spell'}: shown is the biggest that wastes nothing, up to Ascendant.`
}

/** All the steps together, and what is missing. `plan` null: no count is known. */
function Totals({ rows, plan, s, saved }: { rows: CalcStep[]; plan: StepHeld[] | null; s: MoteCalcState; saved: string }): JSX.Element | null {
  const { points, takes, short, voids, beyonds } = stepTotals(rows, plan)
  const spent = voidCount(voids, beyonds)
  if (takes.length === 0 && spent === '') return null
  const motes = takes.length > 0 ? `${gradeList(takes)} ${FAMILY_WORD[s.fam]}s` : ''
  return (
    <Stack spacing={0.25} data-testid="mote-totals">
      <Typography variant="body2">
        <b>{motes === '' ? 'All together:' : `All together, ${plural(points, 'point')}:`}</b>
        {` ${[motes, spent].filter((t) => t !== '').join(', and ')}.`}
      </Typography>
      {saved !== '' && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="mote-void-saves">
          {saved}
        </Typography>
      )}
      {plan !== null && takes.length > 0 && (
        <Typography variant="body2" sx={{ color: short.length > 0 ? 'error.main' : 'success.main' }} data-testid="mote-short">
          {short.length > 0 ? `Still short: ${gradeList(short)}.` : 'You hold enough.'}
        </Typography>
      )}
      {motes !== '' && <Note>{carryNote(s)}</Note>}
      <Note>
        {`A void mote gives the whole step, up to 512 points, and what the bar holds stays.${s.kind === 'item' ? '' : ' Seen on items; assumed the same here.'}`}
      </Note>
    </Stack>
  )
}

/** Motes or fragments, the condensing choice, and the press that drops picked grades. */
function TableControls({ s }: { s: MoteCalcState }): JSX.Element {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <FamilyToggle />
      {s.kind === 'item' && (
        <FilterChip
          label="Condense smaller ones"
          on={s.condense}
          onChange={(condense) => setMoteCalc((now) => ({ ...now, condense }))}
          title="When you are short, count your smaller ones condensed, two into one. It loses points on most grades."
          testId="mote-condense"
        />
      )}
      {Object.keys(s.picks).length > 0 && (
        <Button size="small" onClick={() => setMoteCalc((now) => ({ ...now, picks: {} }))} data-testid="mote-picks-reset">
          Put back the grades
        </Button>
      )}
    </Stack>
  )
}

export function MoteStepTable({ table }: { table: MoteTable }): JSX.Element {
  const s = useMoteCalc()
  const held = heldCounts(s, useMoteFeed())
  const q = moteQuery(s)
  const rows = moteSteps(table, q)
  const plan = held.blank ? null : planHeld(table, q, rows, { counts: held.counts, condense: s.condense })
  return (
    <Paper variant="outlined" sx={{ p: 1.5, minWidth: 0 }}>
      <Stack spacing={1}>
        <TableControls s={s} />
        <Table size="small" data-testid="mote-steps" sx={{ '& td': { verticalAlign: 'top' }, '& td, & th': { px: 1 }, '& th': { whiteSpace: 'nowrap' } }}>
          <TableHead>
            <TableRow>
              <TableCell>Step</TableCell>
              <TableCell>Use</TableCell>
              <TableCell align="right">How many</TableCell>
              <TableCell align="right">You hold</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={stepKey(r)} data-testid="mote-step" data-step={stepKey(r)}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <b>{stepName(r)}</b>
                  {r.need > 0 && <Note>{plural(r.need, 'point')}</Note>}
                </TableCell>
                {r.kind === 'mote' ? <MoteCells table={table} q={q} r={r} held={plan === null ? null : plan[i]} /> : <PlainCells r={r} s={s} table={table} q={q} />}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Totals rows={rows} plan={plan} s={s} saved={savingsText(voidSavings(table, q, rows))} />
      </Stack>
    </Paper>
  )
}
