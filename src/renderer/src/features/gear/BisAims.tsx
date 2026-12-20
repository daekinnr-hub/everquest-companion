// gear/BisAims.tsx: "HIT MY TARGETS" ON THE BEST IN SLOT TAB (owner, 2026-12-12: *"if there is also a
// better way.. I'd love to be able to get MAX stats in everything"*): the switch on the controls, the sets of
// targets over the totals table, and the line above the cards that says what is reached and what is
// short. The targets are `BisPrefs.aims`, never the board's caps, so "Best by tier" comes back untouched.

import type { JSX, ReactNode } from 'react'
import { Box, Button, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { AIM_PRESETS, presetAims, statCapFor, type BisMode, type BisPrefs } from './bisPrefs'
import type { TotalsRow } from './bisText'

export interface AimProps {
  prefs: BisPrefs
  setPrefs: (p: BisPrefs) => void
  /** the attribute cap in force (the log's reincarnations and AAs), unless the player typed another */
  statCap: number
}

/** Best by tier / Hit my targets. Clicking the pressed one keeps it (MUI's null). */
export function ModeToggle({ prefs, setPrefs }: Omit<AimProps, 'statCap'>): JSX.Element {
  return (
    <ToggleButtonGroup exclusive size="small" value={prefs.mode} aria-label="What the sheet looks for" data-testid="bis-mode" onChange={(_e, v: BisMode | null) => v !== null && setPrefs({ ...prefs, mode: v })}>
      <ToggleButton value="tier" data-testid="bis-mode-tier" title="The best item in every slot by your tier board">
        Best by tier
      </ToggleButton>
      <ToggleButton value="aims" data-testid="bis-mode-aims" title="The gear that comes closest to numbers you set: so much of each stat, resists, AC and HP. Your tier board decides what gives way.">
        Hit my targets
      </ToggleButton>
    </ToggleButtonGroup>
  )
}

/** Max everything, Max melee, Tank, Clear. */
export function AimPresets({ prefs, setPrefs, statCap }: AimProps): JSX.Element {
  const cap = statCapFor(prefs, statCap)
  return (
    <>
      {AIM_PRESETS.map(({ preset, label, title }) => (
        <Button key={preset} size="small" variant="outlined" title={title} data-testid={`bis-aims-${preset}`} onClick={() => setPrefs({ ...prefs, aims: presetAims(preset, { cap, split: prefs.split }) })}>
          {label}
        </Button>
      ))}
      <Button size="small" color="warning" data-testid="bis-aims-clear" onClick={() => setPrefs({ ...prefs, aims: {} })}>
        Clear
      </Button>
    </>
  )
}

/** Over the totals table: the sets, and what a target counts. */
export function AimBar(props: AimProps): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="bis-aims-bar">
      <AimPresets {...props} />
      <Typography variant="caption" sx={{ color: 'text.secondary', flexBasis: '100%' }}>
        The sheet finds the gear that comes closest to the numbers in the Target column; type your own there. Attributes count your whole character: gear, race, AAs and, with My buffs on, your buffs. Everything else counts gear and buffs. HP and Mana are the points on the items; what STA, WIS and INT add to them is not in the number. When it does not all fit, the stat in the higher tier on your board wins, and a stat in Unassigned is not aimed for.
      </Typography>
    </Stack>
  )
}

/** The line above the cards; with no target yet, the sets to start from beside it. */
export function AimSummary({ text, empty, children }: { text: string; empty: boolean; children: ReactNode }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <Typography variant="body2" data-testid="bis-aims-summary">{text}</Typography>
      {empty && children}
    </Stack>
  )
}

/** Beside a target: reached, how far short, and the most there is where no gear reaches it. */
export function AimNote({ row }: { row: TotalsRow }): JSX.Element | null {
  const { aim } = row
  if (aim === undefined) return null
  return (
    <Box component="span" data-testid={`bis-aim-note-${row.chip}`} sx={{ fontSize: 12, whiteSpace: 'nowrap', textAlign: 'right', color: aim.idle ? 'text.disabled' : aim.reached ? 'success.main' : 'warning.main' }}>
      {aim.note}
      {aim.most !== undefined && <Box component="span" title="With every slot spent on this stat alone, under the same rules (Lore once, weapons by your ratio tier)" sx={{ display: 'block', color: 'text.secondary' }}>{aim.most}</Box>}
    </Box>
  )
}
