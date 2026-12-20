// spells/SpellbookToolbar.tsx — THE FILTERS, AND THE ONE SLIDER THAT MOVES EVERY NUMBER BELOW.
//
// Split from `SpellbookView` because that file is at this tree's 400-code-line factoring ceiling
// and because these are two subjects: a toolbar is about ASKING, and the view under it is about
// answering. Nothing here holds state - every control is driven by the view's `SpellbookQuery` and
// reports a whole new one, which is what keeps "what is the list showing" a single value.
//
// ── THE TIER SLIDER IS THE GEAR TAB'S, IN THIS TAB'S VOCABULARY ────────────────────────────────
//
// `gear/UpgradeSlider.tsx` is the precedent and its law is the one that matters: the control says
// what it is simulating PERMANENTLY, at every position including base, so nobody reads a scaled
// number thinking it is their own. The gear tab measured 6,766 rows at ~18 ms and shipped a live
// slider on that; this corpus is a third of that size and does strictly less per row, so a live one
// is affordable here too - and the view still reads the tier through `useDeferredValue`, so the
// thumb never waits on a re-sort.
//
// AND IT SAYS WHICH NUMBERS ARE ACTUALLY MOVING, which the gear slider never had to. A gear tier
// lifts every stat on the item; a spell tier lifts damage on a nuke, ticks on a DoT, nothing at all
// on a buff's grants. A slider that silently did nothing for half the corpus would read as broken,
// so the caption names the rate the CURRENT category filter implies, and says plainly when the
// filtered set has no magnitudes to move.

import type { JSX } from 'react'
import { Stack, TextField, Typography } from '@mui/material'
import type { GearClasses } from '../gear/gearData'
import {
  UPGRADE_CATEGORIES,
  UPGRADE_CATEGORY_LABEL,
  type UpgradeCategory
} from '@shared/spellUpgrade'
import { magnitudeRatePercent, type SpellbookQuery } from '@shared/spellbook'
import { FilterChip } from '../../components/FilterChip'
import ChipMultiSelect from '../../components/ChipMultiSelect'
import SpellTierSlider, { tierLabel } from './SpellTierSlider'
import { SpellClassOffer, SpellClassPicker } from './SpellClassFilter'
import { EraWarning } from '../../components/EraWarning'
import { currentEraLabel } from '@shared/eraScope'
import { ClearFilters } from '../../lib/ClearFilters'

// Re-exported: it moved to the shared control and this module was its home.
export { tierLabel }

/**
 * What the slider is DOING to the visible list, in one clause.
 *
 * The categories currently filtered to decide this: with `nuke` picked it is "+6% damage a tier",
 * with `buff` picked it is the honest "no magnitudes move". With nothing picked the corpus holds
 * both kinds and the caption says so rather than picking a number that is wrong for half the rows.
 */
export function tierEffectNote(categories: readonly UpgradeCategory[]): string {
  const picked = categories.length > 0 ? categories : UPGRADE_CATEGORIES
  const rates = new Set(picked.map(magnitudeRatePercent))
  if (rates.size === 1) {
    const only = [...rates][0]
    return only === null
      ? 'these categories gain duration, mana and cast time only - their numbers do not change'
      : `+${String(only)}% to the numbers per tier, plus mana and cast time`
  }
  return 'mixed categories - each row moves at its own rate'
}

export interface SpellbookToolbarProps {
  query: SpellbookQuery
  onQuery: (next: SpellbookQuery) => void
  tier: number
  onTier: (next: number) => void
  /**
   * The class filter's whole state - the pinned list, what the app detects, and the two writers.
   *
   * The SAME hook the Gear tab runs (`useFollowingClasses`), under this tab's own storage key. It
   * is passed in rather than called here because a toolbar that owned it would hold a second copy
   * of the same key, and only one of the two would re-read storage after the other wrote it
   * (`useRemembered` reads its key once, on mount).
   */
  classes: GearClasses
  /** How many rows survived, so the toolbar can say what it did. */
  shown: number
  total: number
  /** A spellbook export of this character has been read, so what is missing can be told. */
  bookKnown: boolean
  /** The Columns picker, drawn beside the count (it shapes the table, it narrows nothing). */
  columns?: JSX.Element
}

/** The props the two rows share. Split out so neither row re-declares the query contract. */
type RowProps = Pick<SpellbookToolbarProps, 'query' | 'onQuery'>

const OWNERSHIP_CHIPS = [
  { id: 'owned', label: 'I have', title: 'Only spells in your spellbook: your last /outputfile spellbook, plus what your log saw you scribe since.' },
  { id: 'missing', label: "I don't have", title: 'Only spells not in your spellbook, on any loadout. Pick your classes to see what you could still get.' }
] as const

/** What the greyed chips need, said beside them (owner, 2026-12-17): the app reads the export by itself once it is written. */
export const OWNERSHIP_HINT = 'Type /outputfile spellbook in game to use these'

/**
 * In the book, or not (PR #31). Greyed with no export, which alone proves a spell missing; one already on can always be
 * turned off. While greyed, one line beside them says what to type: a player could not tell why they did nothing.
 */
function OwnershipChips({ query, onQuery, bookKnown }: RowProps & { bookKnown: boolean }): JSX.Element {
  return (
    <>
      {OWNERSHIP_CHIPS.map((c) => {
        const on = query.ownership === c.id
        return (
          <FilterChip
            key={c.id}
            label={c.label}
            on={on}
            onChange={(next) => onQuery({ ...query, ownership: next ? c.id : undefined })}
            title={bookKnown ? c.title : `${OWNERSHIP_HINT}.`}
            disabled={!bookKnown && !on}
            testId={`spellbook-${c.id}`}
          />
        )
      })}
      {!bookKnown && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="spellbook-ownership-hint">
          {OWNERSHIP_HINT}
        </Typography>
      )}
    </>
  )
}

/**
 * ROW ONE - what to show. Search, the two pickers, and the two one-click questions.
 *
 * Its own component because the toolbar crossed this tree's 100-line-per-function ceiling, and the
 * seam the ceiling was pointing at is the real one: this row asks WHICH SPELLS and the row below
 * asks AT WHAT TIER, which are different questions that happen to sit together.
 */
function FilterRow({
  query,
  onQuery,
  classes,
  bookKnown
}: RowProps & { classes: GearClasses; bookKnown: boolean }): JSX.Element {
  const categories = query.categories ?? []
  const worth = query.payoffMagnitudeOnly === true
  const newest = query.newestOnly === true
  const inEra = query.inEraOnly === true
  const source = query.source
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <TextField
        size="small"
        label="Search spells"
        value={query.text ?? ''}
        onChange={(e) => onQuery({ ...query, text: e.target.value })}
        slotProps={{ htmlInput: { 'data-testid': 'spellbook-search' } }}
        sx={{ minWidth: 200 }}
      />
      <ClearFilters view="spells" />
      {/* THE GEAR TAB'S CLASS FILTER, WHOLE - `SpellClassFilter`, which the Upgrades tab draws too. */}
      <SpellClassPicker classes={classes} />
      <ChipMultiSelect
        options={UPGRADE_CATEGORIES}
        value={[...categories]}
        onChange={(next) => onQuery({ ...query, categories: next })}
        label="Kind"
        placeholder="every kind"
        optionLabel={(c) => UPGRADE_CATEGORY_LABEL[c]}
        minWidth={150}
      />
      {/* ONE CLICK TO THE QUESTION MOST READERS ARRIVE WITH. It is a chip rather than a default
          because a browser that opened pre-filtered to your trio would answer a question the reader
          had not asked yet - and the owner's standing ask was explicitly to be able to look OUTSIDE
          his classes in order to compare. */}
      {/* THE OFFER, not a toggle - `SpellClassFilter` says what it does. */}
      <SpellClassOffer classes={classes} />
      {/* The owner's question 2, as one click: hide everything a tier does not improve. */}
      {/* THE OWNER'S THIRD ONE-CLICK QUESTION (2026-09-10): *"I don't need to see 5 different
          versions of regeneration or poison resist"*. It hides a rung whose own line has a later
          one for the classes on screen - `SpellbookQuery.newestOnly` states why that is read off
          the shipped ladders rather than matched on names. */}
      {/* MALKIL'S ASK (2026-09-10): *"It's also showing spells that are not yet available in EQL.
          This wouldn't be a problem if it could be toggled to not show them."* The fold has had
          `inEraOnly` since it was written; what it never had was a control. OFF by default, and
          the hint says why: he also reports that *"there are some 'out of era' spells and items
          that are available in EQL"*, so this narrows on a verdict that is the wiki's rather than
          the game's, and defaulting it on would hide spells he can really buy. */}
      <FilterChip
        label="In era only"
        on={inEra}
        onChange={(on) => onQuery({ ...query, inEraOnly: on ? true : undefined })}
        title={`Hide spells the wiki places outside ${currentEraLabel()}. The verdict is the wiki's, not the game's, and it is wrong about a few - so this is a filter you turn on, not a default.`}
        testId="spellbook-era-only"
      />
      <EraWarning />
      <FilterChip
        label="Newest rank only"
        on={newest}
        onChange={(on) => onQuery({ ...query, newestOnly: on ? true : undefined })}
        title="Show only the top rung of each SPELL LINE - the Line column names it, and hovering a row says what it replaces. It reads the shipped ladders rather than matching names, which is why Regeneration hides behind Chloroplast. Scoped to the classes you are showing: a rung is only hidden when its replacement is on screen too and one of those classes can cast it at today's level cap. A set (the travel spells, the Enchant metals) is not a ladder: each member stays."
        testId="spellbook-newest-only"
      />
      <FilterChip
        label="Worth upgrading"
        on={worth}
        onChange={(on) => onQuery({ ...query, payoffMagnitudeOnly: on ? true : undefined })}
        title="Only spells whose damage or healing actually rises with a mote tier. Everything else buys duration, mana and cast time only."
        testId="spellbook-worth-upgrading"
      />
      {/* THE OWNER'S KUNARK QUESTION (2026-12-08): which spells are sold and where, which only drop. The
          Source column says it per row; these two narrow to one answer. */}
      <FilterChip
        label="Sold"
        on={source === 'sold'}
        onChange={(on) => onQuery({ ...query, source: on ? 'sold' : undefined })}
        title="Only spells a vendor sells: the wiki's spell page lists one, or your log saw a merchant offer or sell the scroll."
        testId="spellbook-source-sold"
      />
      <FilterChip
        label="Drop only"
        on={source === 'drop'}
        onChange={(on) => onQuery({ ...query, source: on ? 'drop' : undefined })}
        title="Only spells the wiki says drop, with no vendor known from the wiki or from your log."
        testId="spellbook-source-drop"
      />
      <OwnershipChips query={query} onQuery={onQuery} bookKnown={bookKnown} />
    </Stack>
  )
}

/** ROW TWO - at what tier, what that does, and how many rows survived. */
function TierRow({
  categories,
  tier,
  onTier,
  shown,
  total,
  columns
}: {
  categories: readonly UpgradeCategory[]
  tier: number
  onTier: (next: number) => void
  shown: number
  total: number
  columns?: JSX.Element
}): JSX.Element {
  return (
    <SpellTierSlider
      tier={tier}
      onTier={onTier}
      note={tierEffectNote(categories)}
      testId="spellbook-tier-slider"
      trailing={
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          {columns}
          <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="spellbook-count">
            {shown === total ? `${String(total)} spells` : `${String(shown)} of ${String(total)} spells`}
          </Typography>
        </Stack>
      }
    />
  )
}

export default function SpellbookToolbar({
  query,
  onQuery,
  tier,
  onTier,
  classes,
  shown,
  total,
  bookKnown,
  columns
}: SpellbookToolbarProps): JSX.Element {
  return (
    <Stack spacing={1} sx={{ mb: 1 }} data-testid="spellbook-toolbar">
      <FilterRow query={query} onQuery={onQuery} classes={classes} bookKnown={bookKnown} />
      <TierRow
        categories={query.categories ?? []}
        tier={tier}
        onTier={onTier}
        shown={shown}
        total={total}
        columns={columns}
      />
    </Stack>
  )
}
