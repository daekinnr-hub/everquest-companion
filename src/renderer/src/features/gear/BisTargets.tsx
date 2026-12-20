// gear/BisTargets.tsx — THE TOTALS TABLE AND ITS TARGETS (owner, 2026-11-24: *"what if I want to set targets
// for stats in the bottom also?"*; *"resist gear should have a target of about 200 if you're going to be
// tanking"*; *"default off and if they click a button they can assign targets"*).
//
// A TARGET IS THE BOARD'S CAP, not a second idea: the stat counts only up to it across the loadout, so
// the sheet stops buying it there and spends the slots on other stats. The chip menu's "Cap the
// loadout at" and this column edit the same number. Off by default: the column and its fill buttons
// show only after "Set targets".
//
// THE ATTRIBUTE CAP: 510 hard, or the soft cap the log's reincarnations and the Alt. Advancement ranks give
// (shared/reincarnationCap.ts, owner 2026-11-25). "Your stat cap" starts there; a number the player types wins.
//
// WHILE THE SHEET AIMS FOR TARGETS ("Hit my targets", owner, 2026-12-12; BisAims.tsx) the same table is the
// editor: the column is always open, its numbers are `BisPrefs.aims` and not the caps, and beside each
// stands whether the loadout reaches it.

import { useEffect, useState, type JSX } from 'react'
import { Box, Button, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import type { BoardStat, TierSetup } from '@shared/planner/tierChips'
import { statCapCaption, type StatCap } from '@shared/reincarnationCap'
import { AimBar, AimNote } from './BisAims'
import { CAPPED_ATTRIBUTES, LEGENDS_STAT_CAP, statCapFor, tankResistTargets, withAims, withCaps, type BisPrefs } from './bisPrefs'
import { DIFF_COLOUR } from './BisParts'
import { LANE_COLOUR, LANE_INK, type TotalsRow } from './bisText'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'

type TotalsCol = 'stat' | 'tier' | 'best' | 'worn' | 'outside' | 'withBuffs' | 'cap'
// The rows start best lane first; Tier sorts by that lane order, Unassigned last.
const SORT: ColumnSortSpec<TotalsCol> = { keys: ['stat', 'tier', 'worn', 'best', 'outside', 'withBuffs', 'cap'], initial: null, natural: namesUpNumbersDown<TotalsCol>(['stat', 'tier']) }
const shown = (text: string): number | null => {
  const n = Number.parseFloat(text)
  return Number.isFinite(n) ? n : null
}
function totalsValue(r: TotalsRow, k: TotalsCol, laneRank: ReadonlyMap<string, number>, targets: boolean): SortValue {
  if (k === 'stat') return r.label
  if (k === 'tier') return r.tier === 'Off' ? null : laneRank.get(r.tier)
  if (k === 'cap') return targets ? r.capValue : shown(r.cap)
  if (k === 'outside') return r.outsideN ?? null
  return shown(r[k])
}

const WITH_BUFFS_TITLE =
  'The Best in slot gear plus the column beside it: the buffs Spells > Spell sets suggests that you can cast now (hover the column for what is counted and what is not), and on STR, DEX, AGI and CHA your race, classes and Innate Eminence. AC, HP, Mana and the rest leave out what you have with no gear on. Amber is past your cap: hover for how much counts.'

export interface BisTargetsProps {
  rows: readonly TotalsRow[]
  /** the slider's tier the totals are at */
  plus: number
  prefs: BisPrefs
  setPrefs: (p: BisPrefs) => void
  setup: TierSetup
  /** the attribute cap in force: hard 510 or the reincarnation soft cap */
  statCap: StatCap
  /** the rows are for "Hit my targets" (`bisAimText.aimRows`): the column edits the aims, not the caps */
  aiming: boolean
}

type SetTarget = (chip: TotalsRow['chip'], v: number | undefined) => void

/** One target box: typed freely, committed on Enter or leaving the box; empty clears it. */
function TargetInput({ row, onSet }: { row: TotalsRow; onSet: SetTarget }): JSX.Element {
  const [text, setText] = useState(row.capValue === undefined ? '' : String(row.capValue))
  useEffect(() => setText(row.capValue === undefined ? '' : String(row.capValue)), [row.capValue])
  const commit = (): void => {
    const n = Number(text)
    onSet(row.chip, text.trim() === '' || !Number.isFinite(n) || n <= 0 ? undefined : n)
  }
  return (
    <TextField
      size="small"
      value={text}
      placeholder={row.capDefault === undefined ? 'none' : String(row.capDefault)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': `bis-target-${row.chip}`, style: { textAlign: 'right', padding: '2px 6px' } } }}
      sx={{ width: 90 }}
    />
  )
}

function Toolbar({ prefs, setPrefs, setup, statCap: inForce }: Omit<BisTargetsProps, 'rows' | 'plus' | 'aiming'>): JSX.Element {
  const typed = statCapFor(prefs, inForce.value)
  const [cap, setCap] = useState(String(typed))
  useEffect(() => setCap(String(typed)), [typed])
  const set = (change: Partial<Record<BoardStat, number | undefined>>): void => setPrefs(withCaps(prefs, setup, change))
  const statCap = Number(cap) > 0 ? Math.round(Number(cap)) : inForce.value
  // Only a number the player changed is kept, so the cap follows the next reincarnation by itself.
  const kept = statCap === inForce.value ? LEGENDS_STAT_CAP : statCap
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="bis-targets-bar">
      <Button size="small" variant={prefs.targets ? 'contained' : 'outlined'} onClick={() => setPrefs({ ...prefs, targets: !prefs.targets })} data-testid="bis-targets-toggle">
        {prefs.targets ? 'Hide targets' : 'Set targets'}
      </Button>
      {prefs.targets && (
        <>
          <Button size="small" variant="outlined" onClick={() => set(tankResistTargets(setup.split))} data-testid="bis-targets-resists">
            Resists 200 (tanking)
          </Button>
          <TextField
            size="small"
            label="Your stat cap"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            onBlur={() => setPrefs({ ...prefs, statCap: kept })}
            slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'bis-stat-cap' } }}
            sx={{ width: 120 }}
          />
          <Button size="small" variant="outlined" onClick={() => setPrefs({ ...withCaps(prefs, setup, Object.fromEntries(CAPPED_ATTRIBUTES.map((c) => [c, statCap]))), statCap: kept })} data-testid="bis-targets-attrs">
            Attributes to the cap
          </Button>
          <Button size="small" color="warning" onClick={() => set(Object.fromEntries(Object.keys(prefs.caps).map((c) => [c, undefined])))} data-testid="bis-targets-clear">
            Clear targets
          </Button>
          <Typography variant="caption" sx={{ color: 'text.secondary', flexBasis: '100%' }}>
            A target stops a stat counting once the loadout reaches it, so the sheet spends the remaining slots on your other stats. An attribute's target and cap hold your whole character: gear, race, AAs and, with My buffs on, your buffs. Attributes are capped at {statCapCaption(inForce)}, STA inside HP and INT/WIS inside Mana too; a target you set wins.
          </Typography>
        </>
      )}
    </Stack>
  )
}

/** The stat's lane in its board colour. */
function TierBadge({ tier }: { tier: string }): JSX.Element {
  const off = tier === 'Off'
  return (
    <Box component="span" sx={{ display: 'inline-block', minWidth: 22, px: 0.75, borderRadius: 0.75, textAlign: 'center', fontSize: 12, fontWeight: 700, lineHeight: '20px', bgcolor: LANE_COLOUR[tier], color: off ? 'text.primary' : LANE_INK }}>
      {off ? 'Unassigned' : tier}
    </Box>
  )
}

/** The best total, with its change from what is worn beside it in the good / bad colours. */
function BestCell({ row }: { row: TotalsRow }): JSX.Element {
  return (
    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
      {row.best}
      <Box component="span" data-testid={`bis-totals-diff-${row.chip}`} title="The change from what you wear" sx={{ display: 'inline-block', width: 52, ml: 0.5, fontSize: 12, color: DIFF_COLOUR[row.ahead] }}>
        {row.diff}
      </Box>
    </TableCell>
  )
}

/** A thin bar of how full a cap or a target is; `full` is its colour at the end: amber at a cap, green at a target. */
function FillBar({ fill, full }: { fill: number | undefined; full: string }): JSX.Element | null {
  if (fill === undefined) return null
  return (
    <Box sx={{ height: 3, mt: 0.25, ml: 'auto', width: 88, borderRadius: 1, bgcolor: 'action.hover', overflow: 'hidden' }}>
      <Box sx={{ height: 1, width: `${String(Math.round(Math.max(0, fill) * 100))}%`, bgcolor: fill >= 1 ? full : 'primary.main' }} />
    </Box>
  )
}

/** The cap over its bar. */
function CapText({ row }: { row: TotalsRow }): JSX.Element {
  return (
    <>
      {row.cap}
      <FillBar fill={row.fill} full="warning.main" />
    </>
  )
}

/** A target the sheet aims for: its box over its bar, how it stands before it. */
function AimCell({ row, onSet }: { row: TotalsRow; onSet: SetTarget }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
      <AimNote row={row} />
      <Box>
        <TargetInput row={row} onSet={onSet} />
        <FillBar fill={row.fill} full="success.main" />
      </Box>
    </Stack>
  )
}

/** Best with buffs: amber past a cap; aiming for a target, green once it is reached. */
const withBuffsColour = (r: TotalsRow): string | undefined => (r.aim?.reached === true ? 'success.main' : r.withBuffsWhy === undefined ? undefined : 'warning.main')

export default function BisTargets({ rows, plus, prefs, setPrefs, setup, statCap, aiming }: BisTargetsProps): JSX.Element {
  const onSet: SetTarget = (chip, v) => setPrefs(aiming ? withAims(prefs, { [chip]: v }) : withCaps(prefs, setup, { [chip]: v }))
  const targets = aiming || prefs.targets
  const sort = useColumnSort(TABLE_SORT_KEYS.bisTotals, SORT)
  const laneRank = new Map<string, number>()
  for (const r of rows) if (!laneRank.has(r.tier)) laneRank.set(r.tier, laneRank.size)
  const sorted = sortByColumn(rows, sort.sort, (r, k) => totalsValue(r, k, laneRank, targets), (r) => r.label)
  return (
    <Stack spacing={1}>
      {aiming ? <AimBar prefs={prefs} setPrefs={setPrefs} statCap={statCap.value} /> : <Toolbar prefs={prefs} setPrefs={setPrefs} setup={setup} statCap={statCap} />}
      {/* ITS OWN SIDEWAYS SCROLL (owner, 2026-12-12, the whole Best in slot page shifted left at a wide window): in Hit
          my targets the target inputs make the table wider than a 1000-1100 px window's view; it scrolls in this box,
          never the page (WORKFLOW.md, "Tables fit their content, up to a max"). */}
      <Box sx={{ overflowX: 'auto', maxWidth: '100%' }} data-testid="bis-totals-scroll">
        <Table size="small" data-testid="bis-totals" sx={{ maxWidth: 1080 }}>
          <TableHead>
            <TableRow>
              <SortHeadCell col="stat" state={sort} testid="bis-totals-sort-stat">
                Stat
              </SortHeadCell>
              <SortHeadCell col="tier" state={sort} testid="bis-totals-sort-tier">
                Tier
              </SortHeadCell>
              <SortHeadCell col="worn" state={sort} align="right" testid="bis-totals-sort-worn">
                {`Worn (+${String(plus)})`}
              </SortHeadCell>
              <SortHeadCell col="best" state={sort} align="right" testid="bis-totals-sort-best">
                {`Best in slot (+${String(plus)})`}
              </SortHeadCell>
              <SortHeadCell col="outside" state={sort} align="right" testid="bis-totals-sort-outside">
                {prefs.countBuffs ? 'Race, AAs, buffs' : 'Race, AAs'}
              </SortHeadCell>
              <SortHeadCell col="withBuffs" state={sort} align="right" testid="bis-totals-sort-with-buffs">
                <span title={WITH_BUFFS_TITLE}>{prefs.countBuffs ? 'Best with buffs' : 'Best with race, AAs'}</span>
              </SortHeadCell>
              <SortHeadCell col="cap" state={sort} align="right" testid="bis-totals-sort-cap">
                {targets ? 'Target' : 'Cap'}
              </SortHeadCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sorted.map((r) => (
              <TableRow key={r.chip} hover>
                <TableCell sx={{ fontWeight: 600 }} title={r.labelWhy} data-testid={`bis-totals-stat-${r.chip}`}>
                  {r.label}
                  {r.labelNote !== undefined && <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }} data-testid="bis-totals-mana-note">{r.labelNote}</Typography>}
                </TableCell>
                <TableCell><TierBadge tier={r.tier} /></TableCell>
                <TableCell align="right" sx={{ color: r.capValue === undefined ? 'text.secondary' : r.wornReached ? 'success.main' : 'warning.main' }}>{r.worn}</TableCell>
                <BestCell row={r} />
                <TableCell align="right" title={r.outsideWhy} data-testid={`bis-outside-${r.chip}`} sx={{ color: 'text.secondary' }}>{r.outside ?? ''}</TableCell>
                <TableCell align="right" title={r.withBuffsWhy} data-testid={`bis-with-buffs-${r.chip}`} sx={{ fontWeight: 600, color: withBuffsColour(r) }}>{r.withBuffs}</TableCell>
                <TableCell align="right">{aiming ? <AimCell row={r} onSet={onSet} /> : targets ? <TargetInput row={r} onSet={onSet} /> : <CapText row={r} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Stack>
  )
}
