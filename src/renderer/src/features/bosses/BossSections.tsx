// BossSections — the two ways of sectioning the roster, and the one Section that draws a header and its
// entries in either LAYOUT (List rows, BossListRow.tsx; Tile portraits, BossTile.tsx; owner-approved
// redesign, 2026-12-11). Split out of BossView so that view is the toolbar + the filtering it owns.
//
// TWO GROUPINGS, ONE GRID. `CategorySection` is EQ raid progression order, one section per zone
// (Nagafen's Lair → Permafrost → The Hole → Kedge Keep → Fear → Hate → Sky) and stays the default:
// it is what the roster is FOR. `LoadoutSections` answers the other question this app can now ask — "which classes was I running when I killed these?" — by
// TIME-JOINING each kill run against the class-combo intervals (loadoutGroups.ts, which owns
// the pure half of that join, over shared/comboIndex).
//
// THE JOIN IS A DISPLAY GROUPING AND NOTHING ELSE. bossStatus.ts stays combo-unaware, no kill
// record is stamped with an interval id (ids are recompute-unstable by design — see
// shared/comboIndex.ts), and no signal changes: the same kills, the same confetti, the same
// bossDefeat sound. Only the headers above them are new.
//
// ONE ROW PER TIER-RUN, not per target (2026-08-04). The rule used to be "a target killed
// repeatedly lands under the loadout of its MOST RECENT kill" — the only rule the old
// five-scalar kill record could state, since it carried a `bestTier` and a `lastTs` that could
// come from different kills. It filed Lord of Ire's d4 badge (Aug 01, PAL/MNK/ENC) under the
// ROG/PAL/BER interval covering its Aug 03 d0 kill. The record is now per instance tier
// (shared/kills.ts), so a multi-tier target splits into one card per tier: each joins the
// combo interval at ITS OWN most recent kill and wears ITS OWN tier badge, and the header's
// claim is true of every card under it. Single-tier targets — nearly all of them — project to
// exactly the card they rendered before.
//
// ONE SECTION PER LOADOUT (JOS-236, 2026-08-12). A section is a claim about CLASSES, not about a
// span of the timeline, so every interval stating the same trio draws ONE header here — the
// owner's board was showing PAL / MNK / ENC twice because he had swapped away and back. The rule
// and everything it decides (which member's chips, whose provenance, how the union span is
// worded, what the badge means) lives in loadoutGroups.ts's header; this file only draws it:
// `spansText` over the section's members instead of `spanText` over one, and a tooltip that
// spells the stretches out when there is more than one.
//
// AND A HEADER MAY DECLINE TO NAME A LOADOUT (JOS-239, 2026-08-12). The owner's roster showed Lord
// Nagafen defeated at D4 under `ENC / WIZ / MNK`; the wizard was level 25 and had never entered the
// zone. `loadoutGroups` now routes intervals that fail the confidence gate into ONE unresolved
// section, and this file draws it as `Mixed loadouts` + the spans — deliberately the same shape as
// the `Loadout not known` header, because it is the same kind of sentence (a fact about our
// knowledge, not about the classes) and the surface should not grow a third dialect for it.

import { type JSX, memo, useMemo } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import type { TargetStatus } from './bossStatus'
import { tierLadder, type TierLock } from './lockout'
import { loadoutGroups, type LoadoutCard, type LoadoutGrouping } from './loadoutGroups'
import type { MobTarget } from '../mobs/mobTarget'
import { useComboIntervals } from '../profiles/ClassComboData'
import { ProvenanceChip, SlotChips } from '../profiles/ClassComboChips'
import { spanText, spansText } from '../profiles/ClassComboLabels'
import { Tooltip } from '../../lib/Tooltip'
import { mobTargetForStatus, type EntryProps } from './bossCard'
import { BossTile } from './BossTile'
import { BossListRow } from './BossListRow'
import { zoneCount, type BossDensity, type BossLayout } from './raidBoard'
import { readingOf, type BossReading } from './bossReadings'
import { useBoardReadings } from './useBossFacts'

/** The space between a zone box's tiles, per size (MUI spacing units). */
const TILE_GAP: Record<BossDensity, number> = { compact: 0.75, medium: 1, comfortable: 1.25, large: 1.5 }

/** The board's presentation knobs - everything a section needs except its rows. */
interface GridProps {
  /** LIST rows or TILE portraits (the toolbar's remembered choice) */
  layout: BossLayout
  /** the toolbar's size, smallest to biggest: compact | medium | comfortable | large */
  density: BossDensity
  flashing: Set<string>
  onOpenMob: (t: MobTarget) => void
  /**
   * THE VIEW MODE, and the only thing that distinguishes the two (JOS-74). Absent = OVERALL. Present =
   * THIS WEEK: it answers, per entry, which difficulties that entry's kills have you on loot lockout at.
   * It takes the ENTRY's status, so a loadout section's per-tier entries each report their own tier.
   */
  lockOf?: (s: TargetStatus) => TierLock[]
  /**
   * WEEK VIEW ONLY. `baseTs(s)` is the live manual d0-clear timestamp (or undefined) and goes straight
   * into `tierLadder`; `canMarkBase(s)` is the gate (a credited open-world/unknown kill this week);
   * `onToggleBase(s)` flips the mark.
   */
  manualClear?: { baseTs: (s: TargetStatus) => number | undefined; canMarkBase: (s: TargetStatus) => boolean; onToggleBase: (s: TargetStatus) => void }
  /** Is this target hidden (issue #32)? A hidden entry renders only under the toolbar's peek. */
  hiddenOf?: (name: string) => boolean
  /** The entry's own hide/unhide control writes through this - the one writer of the set. */
  onToggleHidden?: (name: string) => void
}

/** Everything a section needs to draw - identical for both groupings. */
export interface SectionProps extends GridProps {
  list: TargetStatus[]
}

/**
 * One entry. `s` is what the entry DRAWS (for a loadout section, the target seen through one tier run);
 * `whole` is the target's complete kill record, which is what the mob page opens with - clicking the d4
 * entry must not tell the mob page you killed it once. Defined by the loadout grouping, the only producer
 * that makes the two differ.
 */
type CardRow = LoadoutCard

/** The identity rows: an entry that is its own whole target (zone sections + undefeated). */
function wholeRows(list: TargetStatus[]): CardRow[] {
  return list.map((s) => ({ s, whole: s }))
}

/** What one entry is drawn from: its own flags, and knobs whose identity holds while nothing of theirs moves. */
interface EntryInputs extends CardRow, Omit<GridProps, 'flashing' | 'hiddenOf'> {
  reading: BossReading
  flash: boolean
  hidden: boolean
}

/** One row's entry props, from the grid knobs. */
function entryOf(row: EntryInputs): EntryProps {
  const { lockOf, manualClear, onToggleHidden } = row
  return {
    s: row.s,
    density: row.density,
    reading: row.reading,
    flash: row.flash,
    lock: lockOf?.(row.s),
    // THE LADDER READS `whole`, NOT `s` (JOS-152). "Which of this boss's difficulties has my week taken"
    // is a question about the BOSS: the chip and date describe one tier run under the loadout grouping,
    // but a ladder built from a d4-only slice would grey out four rungs a d0 entry two sections down is
    // showing green. The hand mark rides the same `whole`. Under the zone grouping `whole` IS `s`.
    ladder: lockOf && tierLadder(lockOf(row.whole), manualClear?.baseTs(row.whole)),
    baseMark: manualClear && { canMark: manualClear.canMarkBase(row.whole), onToggle: () => manualClear.onToggleBase(row.whole) },
    onOpen: () => row.onOpenMob(mobTargetForStatus(row.whole)),
    hidden: row.hidden,
    onToggleHidden: onToggleHidden && (() => onToggleHidden(row.s.target.name))
  }
}

/**
 * One entry in the layout's drawing, MEMOIZED: a kill, a keystroke or a cast redraws the entries it changed
 * and no other (2026-12-12). So its props are the inputs, never closures made here per render, and a status
 * keeps its object until its own kills move (bossStatus.keptStatuses).
 */
const Entry = memo(function Entry(props: EntryInputs): JSX.Element {
  return props.layout === 'list' ? <BossListRow {...entryOf(props)} /> : <BossTile {...entryOf(props)} />
})

/**
 * A header and its entries - the ONE section in this feature; both groupings use it. LIST: a block that
 * never splits across the era's columns, the header ruled under. TILE: a box that packs beside its
 * neighbours, so single-boss zones share a row.
 */
function Section({ header, rows, flashing, hiddenOf, ...g }: GridProps & { header: JSX.Element; rows: CardRow[] }): JSX.Element {
  const readings = useBoardReadings()
  const entries = rows.map(({ s, whole }) => {
    const { name } = s.target
    return <Entry key={`${name}:${String(s.bestTier)}`} {...g} s={s} whole={whole} reading={readingOf(readings, name)} flash={flashing.has(name)} hidden={hiddenOf?.(name) ?? false} />
  })
  if (g.layout === 'list') {
    return (
      <Box data-testid="boss-section" sx={{ breakInside: 'avoid', mb: 1.25, display: 'block' }}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 0.5, pb: 0.25, mb: 0.25 }}>{header}</Box>
        {entries}
      </Box>
    )
  }
  return (
    <Box data-testid="boss-section" sx={{ minWidth: 0, maxWidth: '100%' }}>
      <Box sx={{ mb: 0.5 }}>{header}</Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: TILE_GAP[g.density], maxWidth: g.density === 'compact' ? 760 : 'none' }}>
        {entries}
      </Box>
    </Box>
  )
}

/**
 * One progression zone (Nagafen's Lair, Permafrost, The Hole, Kedge Keep, the Planes; the Kunark raids) and its entries. The count follows
 * the mode (owner-approved mockup decision, 2026-12-11): defeated on Overall, locked this week on This Week.
 */
export function CategorySection({ category, list, ...grid }: SectionProps & { category: string }): JSX.Element {
  return (
    <Section
      {...grid}
      rows={wholeRows(list)}
      header={
        <Typography variant="subtitle2" sx={{ color: 'primary.main', fontSize: 13 }}>
          {category}{' '}
          <Typography component="span" data-testid="boss-zone-count" variant="caption" sx={{ color: 'text.secondary' }}>
            ({zoneCount(list, grid.lockOf)})
          </Typography>
        </Typography>
      }
    />
  )
}

const GROUP_RULE = 'Grouped by the loadout you were running for these kills.'
/**
 * Said only where it applies (JOS-236). A section can cover several stretches of the same trio —
 * you swapped away and came back, or a `/who` restated it — and the caption already says how
 * many; the tooltip is where they are spelled out, so the header stays one line.
 */
const MERGED_RULE = 'You ran this loadout more than once; those stretches are one section:'
/**
 * The gated section's sentence (JOS-239). It states the two facts the model has — that the stretch
 * held more than one loadout, and which stretch — and refuses the third. No trio, no chips, no
 * "probably": naming a loadout here is the defect the ticket is about, and a greyed-out guess is
 * still a guess. `MERGED_RULE`'s spelled-out stretches still apply, so a reader can go and look.
 */
const MIXED_RULE =
  'More classes showed up in these stretches than a loadout holds, or your level went backwards inside one - so a swap happened in there that nothing in the log dated. These kills are yours; which loadout took them is not something this app can honestly say.'

/** The loadout header: the slots as chips, its provenance, and the span(s) they cover. */
function LoadoutHeader({ group }: { group: LoadoutGrouping }): JSX.Element {
  const interval = group.interval
  const ranges = group.intervals
  const rule = group.uncertain ? MIXED_RULE : GROUP_RULE
  const title = ranges.length > 1 ? `${rule} ${MERGED_RULE} ${ranges.map(spanText).join('; ')}` : rule
  return (
    <Tooltip title={title}>
      <Stack
        // The header is the sentence this whole feature is judged on, so it is addressable and it
        // states which of the three it is: a named loadout, a gated stretch, or an unattributed
        // one. tests/e2e/bosses-week.e2e.mts reads both attributes.
        data-testid="boss-loadout-header"
        data-loadout={interval ? 'named' : group.uncertain ? 'mixed' : 'unknown'}
        direction="row"
        spacing={0.75}
        useFlexGap
        sx={{ alignItems: 'center', flexWrap: 'wrap' }}
      >
        {interval ? (
          <>
            <SlotChips slots={interval.slots} />
            <ProvenanceChip interval={interval} />
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {spansText(ranges)}
            </Typography>
          </>
        ) : group.uncertain ? (
          <>
            <Typography variant="subtitle2" sx={{ color: 'warning.main' }}>
              Mixed loadouts
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {spansText(ranges)}
            </Typography>
          </>
        ) : (
          <Typography variant="subtitle2" sx={{ color: 'text.secondary' }}>
            Loadout not known
          </Typography>
        )}
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          ({group.rows.length})
        </Typography>
      </Stack>
    </Tooltip>
  )
}

/** Defeated targets, split per tier run and time-joined to the combo intervals (loadoutGroups). */
function useLoadoutGroups(list: TargetStatus[], keep?: (card: TargetStatus) => boolean): LoadoutGrouping[] {
  const intervals = useComboIntervals()
  return useMemo(() => loadoutGroups(intervals, list, keep), [intervals, list, keep])
}

/**
 * The roster sectioned by class loadout. Undefeated targets carry no timestamp to join on, so
 * they keep their own trailing section instead of being silently dropped or attributed.
 *
 * `keep` is the toolbar's "defeated" filter at CARD grain (JOS-237): a card here is one tier run
 * of a target, so a filter that only ran over whole targets would let a run it excludes back onto
 * the screen. Absent = the switch is off and every card stands.
 */
export function LoadoutSections({
  list,
  keep,
  ...grid
}: SectionProps & { keep?: (card: TargetStatus) => boolean }): JSX.Element {
  const groups = useLoadoutGroups(list, keep)
  // A kill only the achievements export states has no time to join on either, but it is a kill: its own section.
  const undefeated = list.filter((s) => !s.fromList && (!s.killed || s.lastTs === 0))
  const listOnly = list.filter((s) => s.fromList)
  return (
    <>
      {groups.map((group) => (
        <Section key={group.key} {...grid} rows={group.rows} header={<LoadoutHeader group={group} />} />
      ))}
      <TrailingSection {...grid} list={listOnly} title="Killed, no date (achievements export)" />
      <TrailingSection {...grid} list={undefeated} title="Not defeated" />
    </>
  )
}

/** A section of whole targets after the loadouts, under a plain title and its count; nothing when empty. */
function TrailingSection({ list, title, ...grid }: SectionProps & { title: string }): JSX.Element | null {
  if (list.length === 0) return null
  return (
    <Section
      {...grid}
      rows={wholeRows(list)}
      header={
        <Typography variant="subtitle2" sx={{ color: 'text.secondary' }}>
          {title}{' '}
          <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
            ({list.length})
          </Typography>
        </Typography>
      }
    />
  )
}
