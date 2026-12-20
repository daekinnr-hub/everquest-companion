// spells/SuggestedBuffSide.tsx - WHAT THE SUGGESTED SET SHOWS AROUND ITS GEMS (fork #13).
//
// The owner (2026-11-30), on Spells > Loadout next to Spells > Spell sets: "to me loadout and spell
// set should be combined into 1 no? loadout barely has anything different, so just incorporate
// things from loadout that are missing into the new Spell sets". What the Loadout tab had and the
// suggested set did not is drawn here, around the suggestion's own gems:
//
//   * the controls: the group strip on Buffs (Garrett, 2026-09-26) and Simulate upgrade (owner,
//     2026-09-10: "on the loadout tab, put the +0 to +10 slider"), which moves the figures and the
//     totals and never the picks: the set is what the ranks the log saw give;
//   * beside the Buffs and Pet sets, the "From your buffs" totals (owner, 2026-09-10);
//   * under them: how sure the stacking is, what a group-mate keeps up on you (by caster, in their
//     colour), and "Left out, and why" with what each buff that lost its slot would have given.
//
// NOTHING HERE RANKS OR FILTERS (ruling 4): `suggestSpellSet` and `spellSetBuffSide.ts` do it all.

import { type JSX, type ReactNode } from 'react'
import { Box, Button, Chip, Stack, Typography } from '@mui/material'
import type { GroupGems, SuggestedBuffSide } from '@shared/spellSetBuffSide'
import type { SuggestPaneKind, SuggestedGem, SuggestedSet } from '@shared/spellSetSuggest'
import BuffStatsPanel from './BuffStatsPanel'
import LoadoutParty from './LoadoutParty'
import { RejectRow, TINY_CHIP } from './LoadoutRows'
import SpellTierSlider from './SpellTierSlider'
import InfoTip from '../../lib/InfoTip'
import { sourceCreditText } from '@shared/sourceCredits'
import type { LoadoutGroup } from './useLoadoutGroup'
import { setSpellSetsView, useSpellSetsView } from './spellSetsViewPicks'

/** What the slider moves, per kind: never the picks. */
const SLIDER_NOTE: Record<SuggestPaneKind, string> = {
  buff: 'the totals move (buff stats grow 3% a rank); the picks stay what your ranks give',
  permanent: 'the totals move (buff stats grow 3% a rank); the picks stay what your ranks give',
  pet: 'the totals move (buff stats grow 3% a rank); the picks stay what your ranks give',
  heal: 'the healing figures move; the picks stay what your ranks give',
  damage: 'the damage figures move; the picks stay what your ranks give'
}

/** The group strip on Buffs, and Simulate upgrade on every kind. */
export function SetControls({
  kind,
  tier,
  onTier,
  group
}: {
  kind: SuggestPaneKind
  tier: number
  onTier: (next: number) => void
  group: LoadoutGroup
}): JSX.Element {
  return (
    <Stack spacing={0.5} sx={{ mb: 0.5 }}>
      {kind === 'buff' && <LoadoutParty group={group} />}
      <SpellTierSlider tier={tier} onTier={onTier} testId="spell-suggest-tier" baseLabel="your ranks" note={SLIDER_NOTE[kind]} />
    </Stack>
  )
}

/** The list, with the totals panel beside it on Buffs and Pet. */
export function WithTotals({
  set,
  tier,
  grouped,
  children
}: {
  set: SuggestedSet
  tier: number
  grouped: boolean
  children: ReactNode
}): JSX.Element {
  if (set.buffs === undefined || set.gems.length + set.buffs.group.length === 0) return <>{children}</>
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <Box sx={{ flex: '1 1 420px', minWidth: 0 }}>{children}</Box>
      <Box sx={{ width: 220, flexShrink: 0 }}>
        <BuffStatsPanel totals={set.buffs.totals} tier={tier} grouped={grouped} pet={set.kind === 'pet'} />
      </Box>
    </Stack>
  )
}

/** The stacking check's credit: EQEmu's rules, read beside EQL Info's port (shared/sourceCredits.ts). */
const STACK_CREDIT = `${sourceCreditText('eqemu')} ${sourceCreditText('eql-info')}`

/**
 * HOW SURE THE STACKING IS. `exact`: the player's own spell file answered for every buff, and the
 * verdicts are the game's rules. `flagged`: it answered for none, so two buffs that state the same
 * stat were called conflicting, which is not a stacking verdict. `mixed`: the count of each.
 */
function StackingLine({ side }: { side: SuggestedBuffSide }): JSX.Element {
  const { certainty, read } = side
  const sentence =
    certainty === 'exact'
      ? "Stacking is the game's own rules, read from your EverQuest spell file."
      : certainty === 'mixed'
        ? `Your EverQuest spell file answered for ${String(read.exact)} of these ${String(read.total)} buffs. The rest are marked "probably contests": they state the same stat, which is not a stacking verdict.`
        : 'Without your EverQuest spell file, buffs that state the same stat are taken to conflict, which is not a stacking verdict: the game may run some of them together.'
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'baseline', flexWrap: 'wrap', mt: 0.5 }}>
      <Chip
        size="small"
        variant="outlined"
        data-testid="spell-suggest-certainty"
        data-certainty={certainty}
        color={certainty === 'exact' ? 'success' : certainty === 'mixed' ? 'info' : 'default'}
        label={certainty === 'mixed' ? `${String(read.exact)}/${String(read.total)} exact` : certainty}
        sx={TINY_CHIP}
      />
      {!side.provenOptimal && (
        <Chip
          size="small"
          variant="outlined"
          data-testid="spell-suggest-not-proven"
          label="not proven best"
          title="One group of conflicting buffs was too large to search exhaustively, so this is a good answer rather than a proven best one."
          sx={TINY_CHIP}
        />
      )}
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {sentence}
      </Typography>
      {/* Whose stacking rules these are (owner, 2026-12-14: credit outside sources on the page, behind an (i)). */}
      <InfoTip title={STACK_CREDIT} label={STACK_CREDIT} testId="spell-suggest-stack-credit" />
    </Stack>
  )
}

/** What each group-mate keeps up on you, one block per caster in their colour. */
function GroupBlocks({
  group,
  paint,
  gem
}: {
  group: readonly GroupGems[]
  paint: (caster: string) => string
  gem: (g: SuggestedGem, n: number, caster: string) => JSX.Element
}): JSX.Element | null {
  if (group.length === 0) return null
  return (
    <Box sx={{ mt: 1 }} data-testid="spell-suggest-group">
      <Typography variant="overline" sx={{ color: 'text.secondary' }}>
        Kept up on you by your group
      </Typography>
      <Stack spacing={1}>
        {group.map((g) => (
          <Box
            key={g.caster}
            data-testid="spell-suggest-group-caster"
            data-caster={g.caster}
            sx={{ borderLeft: 2, borderColor: paint(g.caster), pl: 1 }}
          >
            <Typography variant="subtitle2" sx={{ color: paint(g.caster) }}>
              {`${g.caster} (${String(g.gems.length)})`}
            </Typography>
            {g.gems.map((x, i) => gem(x, i + 1, g.caster))}
          </Box>
        ))}
      </Stack>
    </Box>
  )
}

/** Every buff that lost its slot, what beat it and what it would have given; closed until asked for. */
function LeftOut({ side, paint }: { side: SuggestedBuffSide; paint: (caster: string) => string }): JSX.Element | null {
  // Open or closed outlives the pane and the tab (spellSetsViewPicks.ts).
  const open = useSpellSetsView().leftOut
  const setOpen = (next: boolean): void => setSpellSetsView({ leftOut: next })
  if (side.left.length === 0) return null
  return (
    <Box sx={{ mt: 1 }} data-testid="spell-suggest-left-out">
      <Button size="small" data-testid="spell-suggest-left-out-toggle" onClick={() => setOpen(!open)}>
        {`${open ? 'Hide' : 'Show'} left out, and why (${String(side.left.length)})`}
      </Button>
      {open && (
        <Stack>
          {side.left.map((r) => (
            <RejectRow key={r.name} r={r} casters={(r.casters ?? []).map((name) => ({ name, paint: paint(name) }))} />
          ))}
        </Stack>
      )}
    </Box>
  )
}

/** Under the Buffs and Pet gems: the stacking line, the group's share, and the left-out list. */
export function BuffSideDetails({
  side,
  paint,
  gem
}: {
  side: SuggestedBuffSide
  paint: (caster: string) => string
  gem: (g: SuggestedGem, n: number, caster: string) => JSX.Element
}): JSX.Element {
  return (
    <>
      <StackingLine side={side} />
      <GroupBlocks group={side.group} paint={paint} gem={gem} />
      <LeftOut side={side} paint={paint} />
    </>
  )
}
