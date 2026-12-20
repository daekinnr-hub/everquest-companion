// gear/UpgradeSlider.tsx — THE GLOBAL PLUS-STATE SELECTOR: every number in the table, at +N.
//
// AND THE ITEM CARD'S (fork, kaltinril 2026-09-13): the Loot drill-down mounts this same control
// under a wearable item's window (ItemDetailDialog.tsx), where its state is local to the item
// rather than remembered. `testId` and `wrap` are the whole difference between the two mounts.
//
// WHAT IT IS. `ItemUpgradeState` is the in-game item window's `Tier N   x / y` row (phase 0,
// src/shared/itemUpgrade.ts): `full` is the tier 0..10 and `fraction` is the merge exp banked
// toward the next one, out of `2^full`. So the control is TWO sliders and not one — a single
// slider over the 1,024 reachable states would put nine of its eleven tiers in the last third of
// its travel, because the states are not evenly distributed. The tier slider is the one anybody
// drags; the fraction slider appears only where a fraction exists (tier 0 has no denominator, and
// merge exp stops at tier 10 (+11, from Kunark, is the raid item), so neither banks partial exp —
// `normalizeUpgradeState` states that rule and this control obeys it rather than restating it).
//
// WHY A LIVE SLIDER IS ALLOWED HERE. Scaling all 6,766 rows at one state is measured at ~18 ms
// (tests/gearIndex.test.mts prints it on every run), which is inside a frame — that measurement is
// the whole reason the ticket could ask for a live selector instead of an Apply button. The table
// still reads the state through `useDeferredValue` (GearView), so the THUMB is never waiting on a
// re-sort of six thousand rows: the control echoes instantly and the numbers follow, which is the
// same law the search box has obeyed since the beginning.
//
// AND AT TIER 11 AN "AMPLIFIED" BOX (2026-12-12): a +11 item's Amplification slot may hold an exaltation, which adds
// 20% of the +0 DMG, HP, AC, Mana, End, Backstab and attributes and SV Void +2 (itemUpgrade.ts "THE AMPLIFIED +11").
// Off by default, so a +11 reads its slot empty; ticked, every item on the surface reads amplified. It is remembered
// with the slider (`amplified` rides on the same state, kept below +11 so the box comes back ticked at +11, where
// alone it counts: `normalizeUpgradeState`). A WORN item's own slot is the dump's word, not this box's (BisView).
//
// AND IT SAYS WHAT IT IS SIMULATING. The percent label is `percentLabel` — phase 0's own spelling
// of the number the wiki's item slider displays (`+27.5%`) — beside the raw `Tier 2 · 3/4`, so the
// row can be read against the item window in the game without translating anything.
//
// AND A COMPACT FORM FOR A BUSY TOOLBAR (owner, 2026-12-13, Best in slot: "clean up the top part so it uses less
// words"): `compact` labels it "Upgrade" and moves the +11 route and the caller's `note` into one info icon's hover,
// so the row holds the controls and the numbers only. The Gear toolbar and the item card keep the route on screen.

import type { JSX } from 'react'
import { Box, Checkbox, FormControlLabel, Slider, Stack, Typography } from '@mui/material'
import { itemMaxTierNow } from '@shared/eraScope'
import { AMPLIFIED_STATS_NOTE, ITEM_MERGE_MAX_TIER, PLUS11_HOW_TO, PLUS11_HOW_TO_FULL } from '@shared/itemStats'
import { ITEM_UPGRADE_BASE, isAmplified, isPlus11, percentLabel, type ItemUpgradeState } from '@shared/itemUpgrade'
import InfoTip from '../../lib/InfoTip'

/** The tier ticks — every whole level up to the day's cap (+10, +11 from Kunark), read at render. */
function tierMarks(max: number): { value: number }[] {
  return Array.from({ length: max + 1 }, (_, i) => ({ value: i }))
}

/** The same state with the Amplified box as given (the flag kept at any tier; it counts at +11 only). */
function withBox(state: ItemUpgradeState, on: boolean): ItemUpgradeState {
  return on ? { full: state.full, fraction: state.fraction, amplified: true } : { full: state.full, fraction: state.fraction }
}

/** The box's hover: what ticking it counts, in the app's sourced words. */
const AMPLIFIED_TITLE = `Count each item as if its Amplification slot holds an exaltation. ${AMPLIFIED_STATS_NOTE}. Measured with each item's own exaltation; a worn item counts its own slot as your inventory export shows it.`

/** `2^full` — the denominator the game prints, and the fraction slider's ceiling (none from +10). */
function fractionMax(full: number): number {
  return full <= 0 || full >= ITEM_MERGE_MAX_TIER ? 0 : 2 ** full - 1
}

export interface UpgradeSliderProps {
  state: ItemUpgradeState
  onChange: (next: ItemUpgradeState) => void
  /** testid prefix: `gear` on the Gear toolbar (the e2e's spelling), `item` on the item card */
  testId?: string
  /** let the label and the fraction slider fall to a second line — a 340px card, not a toolbar */
  wrap?: boolean
  /** "Upgrade" for a label, and the +11 route and `note` behind one info icon (Best in slot's toolbar) */
  compact?: boolean
  /** with `compact`: a sentence for the info icon's hover, before the +11 route */
  note?: string
}

/** The control's name: "Simulate upgrade", or "Upgrade" in the compact form (its hover says the rest). */
function UpgradeName({ compact }: { compact: boolean }): JSX.Element {
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary', flexShrink: 0 }} title={compact ? 'Simulate an upgrade: every item scored at this tier.' : undefined}>
      {compact ? 'Upgrade' : 'Simulate upgrade'}
    </Typography>
  )
}

/**
 * +11 (Kunark): how it is reached, in the app's own sourced words, beside the +11 numbers. It WRAPS at its spaces
 * (owner, 2026-12-12, cut to "…Void Fragment of the B…" in a narrow Best in slot panel): no `noWrap`, no
 * `minWidth: 0`, so the line shrinks to its longest word and goes on under itself.
 */
function RouteLine({ plus11, testId }: { plus11: boolean; testId: string }): JSX.Element | null {
  if (!plus11) return null
  return (
    <Typography variant="caption" title={PLUS11_HOW_TO_FULL} data-testid={`${testId}-upgrade-how-to-11`} sx={{ color: 'primary.main', fontWeight: 600, flex: '1 1 auto', lineHeight: 1.3 }}>
      {PLUS11_HOW_TO}
    </Typography>
  )
}

/** The compact form's info icon: the caller's note, then at +11 the route and how it is reached. */
function UpgradeInfo({ note, plus11, testId }: { note?: string; plus11: boolean; testId: string }): JSX.Element | null {
  const lines = [note, plus11 ? PLUS11_HOW_TO : undefined, plus11 ? PLUS11_HOW_TO_FULL : undefined].filter((l): l is string => l !== undefined && l !== '')
  if (lines.length === 0) return null
  return (
    <InfoTip
      title={<Box component="span" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>{lines.map((l) => <span key={l}>{l}</span>)}</Box>}
      label={lines.join(' ')}
      testId={`${testId}-upgrade-info`}
    />
  )
}

export default function UpgradeSlider({ state, onChange, testId = 'gear', wrap = false, compact = false, note }: UpgradeSliderProps): JSX.Element {
  const max = fractionMax(state.full)
  const maxTier = itemMaxTierNow()
  const base = state.full === ITEM_UPGRADE_BASE.full && state.fraction === ITEM_UPGRADE_BASE.fraction
  const plus11 = isPlus11(state)
  const amplified = isAmplified(state)
  return (
    <Stack
      direction="row"
      spacing={1.5}
      useFlexGap={wrap}
      sx={{ alignItems: 'center', flexWrap: wrap ? 'wrap' : 'nowrap', minWidth: 0 }}
      data-testid={`${testId}-upgrade`}
    >
      <UpgradeName compact={compact} />

      <Box sx={{ width: 180, flexShrink: 0, px: 1 }}>
        <Slider
          size="small"
          min={0}
          max={maxTier}
          step={1}
          marks={tierMarks(maxTier)}
          value={state.full}
          data-testid={`${testId}-tier-slider`}
          aria-label="Simulated upgrade tier"
          // The fraction is re-clamped by the TIER move, not left to drift: dropping from tier 5 to
          // tier 1 with 17 banked would state a fraction its own denominator (2) cannot hold.
          onChange={(_e, v) => {
            const full = typeof v === 'number' ? v : v[0]
            onChange(withBox({ full, fraction: Math.min(state.fraction, fractionMax(full)) }, state.amplified === true))
          }}
        />
      </Box>

      <Typography
        variant="caption"
        data-testid={`${testId}-upgrade-label`}
        sx={{ color: base ? 'text.secondary' : 'primary.main', flexShrink: 0, fontVariantNumeric: 'tabular-nums', minWidth: 132 }}
        title="What the table is showing: every stat scaled to this upgrade state, the way the item window reads it."
      >
        Tier {state.full}
        {max > 0 && ` · ${String(state.fraction)}/${String(max + 1)}`} · {percentLabel(state)}
        {amplified && ' · amplified'}
      </Typography>

      {/* +11 (Kunark): the Amplification slot, empty unless ticked (itemUpgrade.ts "THE AMPLIFIED +11"). */}
      {plus11 && (
        <FormControlLabel
          control={<Checkbox size="small" checked={amplified} onChange={(e) => onChange(withBox(state, e.target.checked))} data-testid={`${testId}-amplified`} />}
          label={<Typography variant="caption">Amplified</Typography>}
          title={AMPLIFIED_TITLE}
          sx={{ mr: 0, flexShrink: 0 }}
        />
      )}

      {!compact && <RouteLine plus11={plus11} testId={testId} />}

      {/* Only where a fraction can exist. An empty slot is not a disabled control: tier 0 and tier
          10 bank nothing at all, so there is no value to disable. */}
      {max > 0 && (
        <Box sx={{ width: 110, flexShrink: 0, px: 1 }}>
          <Slider
            size="small"
            min={0}
            max={max}
            step={1}
            value={state.fraction}
            data-testid={`${testId}-fraction-slider`}
            aria-label="Merge exp banked toward the next tier"
            onChange={(_e, v) => {
              onChange(withBox({ full: state.full, fraction: typeof v === 'number' ? v : v[0] }, state.amplified === true))
            }}
          />
        </Box>
      )}
      {compact && <UpgradeInfo note={note} plus11={plus11} testId={testId} />}
    </Stack>
  )
}
