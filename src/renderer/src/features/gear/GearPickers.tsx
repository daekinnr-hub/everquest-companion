// gear/GearPickers.tsx — the two chips that say what the Gear tab shows (JOS-297).
//
// ONE CONTROL SHAPE, TWICE. "Which columns" and "which filter controls" are the same gesture over
// two closed vocabularies, so they are one component opened from two chips. The chips live on the
// COUNT LINE rather than in the filter bar (they shared it with the Sets toggle until JOS-325
// retired that surface): both toolbar rows are `nowrap` and full, and neither of these narrows the
// corpus — they change what the surface LOOKS like, which is a different question from what it
// shows.
//
// A MENU, NOT AN INLINE MULTI-SELECT. `ChipMultiSelect` is the house control for picking several
// from a closed list, and it is the wrong one here: it renders the selection as chips INSIDE the
// field, and thirty-three chosen columns would be a field taller than the table it configures. A
// menu costs one click and stays the same height at 0 picks or 33.
//
// AND IT STAYS OPEN WHILE YOU PICK. Choosing columns is a burst — you add four attributes and two
// saves in one go — so a menu that closed on every click would cost six round trips. Escape or a
// click outside closes it, which is the platform's own answer.
//
// RESET IS THE AFFORDANCE THAT MAKES THE MODEL LEGIBLE. `null` (no stored choice) is a real state
// with visible behaviour — the columns follow the filters again — and without one item that
// returns to it the state would be reachable only by clearing storage by hand.
//
// AND SINCE 2026-12-10 (owner: hide any column, fit every width in one click) the Columns menu
// carries a second list above the stats, the identity columns (`PickerGroup`), and the chips that
// shape the table live here together (`ShapePickers`), Fit columns among them.

import { type JSX, type RefObject, useMemo, useState } from 'react'
import { Button, Chip, Divider, Menu, MenuItem, Typography } from '@mui/material'
import { FilterChip } from '../../components/FilterChip'
import { PickerOption } from '../../components/PickerOption'
import { HIDEABLE_COLUMNS, PICKABLE_COLUMNS, columnLabel, type GearColumn } from './gearColumns'
import { DEFAULT_HIDDEN_COLUMNS, GEAR_CONTROLS, GEAR_CONTROL_LABEL, dropColsShown, toggleColumn, toggleControl, toggleHiddenColumn, withDropCols } from './gearPrefs'
import type { GearHideableKey } from './gearFilter'
import { columnName } from './gearHeaders'
import { fitTableWidths } from './GearTableHead'
import type { GearPrefs } from './useGearPrefs'

export interface GearPickerProps<T extends string> {
  /** the chip's word — `Columns`, `Filters` */
  label: string
  /** what the chip's `title` explains, in one clause (the tooltip diet) */
  hint: string
  /** the closed vocabulary, in the order the surface itself uses */
  options: readonly T[]
  optionLabel: (key: T) => string
  /** the stored choice, or `null` while the app's own default is answering */
  chosen: readonly T[] | null
  /** what the checkboxes show while nothing is chosen — the default, made visible */
  fallback: readonly T[]
  /** what "back to the default" says, so each picker can name its own default behaviour */
  resetLabel: string
  /**
   * `gearPrefs.toggleColumn` / `toggleControl` — INJECTED rather than reimplemented here. Adding
   * and removing a key while keeping vocabulary order is the model's rule and it is node-tested;
   * a second copy inside a component is the kind of quiet divergence this repo has paid for before.
   */
  toggle: (base: readonly T[], key: T) => T[]
  onChange: (next: T[] | null) => void
  /** `gear-columns` / `gear-filters` — the toggle, the reset and every option hang off it */
  testId: string
  /** a second list drawn above the options, with state of its own (the Columns picker's identity columns) */
  group?: PickerGroup
  /** one more action under the reset (a fitted table's "Reset column widths", lib/useColumnResize.tsx) */
  action?: PickerAction
}

/** An action row under a picker's reset: its words, its test id, whether there is anything to do. */
export interface PickerAction {
  label: string
  testId: string
  disabled: boolean
  onClick: () => void
}

/**
 * THE COLUMNS PICKER'S OTHER LIST (owner, 2026-12-10: "hide any column"). Wish list, Owned, Source,
 * Slot, Classes, Zone, Level and Mob are not stat columns: they are on unless hidden, and stored as the HIDDEN list
 * (`gearPrefs.sanitizeHiddenColumns`), so they cannot ride the main list's absent-or-explicit
 * choice. They get their own ticks above it, and the reset puts them back to the default set (`DEFAULT_HIDDEN_COLUMNS`).
 */
export interface PickerGroup {
  options: readonly string[]
  optionLabel: (key: string) => string
  /** the options ticked (drawn) */
  on: ReadonlySet<string>
  onToggle: (key: string) => void
  /** every option back on, run by the picker's reset beside its own `onChange(null)` */
  reset: () => void
}

/**
 * ONE PICKER. `chosen ?? fallback` is what the checkboxes read, so the first click PROMOTES the
 * default into an explicit list containing exactly what was already on screen — nothing appears or
 * disappears except the thing that was clicked.
 */
export default function GearPicker<T extends string>({
  label,
  hint,
  options,
  optionLabel,
  chosen,
  fallback,
  resetLabel,
  toggle,
  onChange,
  testId,
  group,
  action
}: GearPickerProps<T>): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const current = chosen ?? fallback
  const on = new Set<string>(current)
  // The chip and the reset read the group too: a hidden identity column is a choice like a picked stat.
  const custom = chosen !== null || group?.options.some((o) => !group.on.has(o)) === true

  return (
    <>
      <Chip
        size="small"
        label={`${label} · ${String(current.length)}`}
        data-testid={`${testId}-toggle`}
        color={custom ? 'primary' : 'default'}
        variant={custom ? 'filled' : 'outlined'}
        title={hint}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ flexShrink: 0 }}
      />
      {/* No Fragment inside a Menu (MUI refuses one as a child): the group is two arrays and a divider. */}
      <Menu
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        slotProps={{ paper: { sx: { maxHeight: 420 } }, list: { dense: true } }}
      >
        <MenuItem
          data-testid={`${testId}-reset`}
          disabled={!custom}
          onClick={() => {
            group?.reset()
            onChange(null)
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {resetLabel}
          </Typography>
        </MenuItem>
        {action !== undefined && (
          <MenuItem data-testid={action.testId} disabled={action.disabled} onClick={action.onClick}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {action.label}
            </Typography>
          </MenuItem>
        )}
        <Divider />
        {group?.options.map((option) => (
          <PickerOption key={option} testId={`${testId}-option-${option}`} checked={group.on.has(option)} label={group.optionLabel(option)} onClick={() => group.onToggle(option)} />
        ))}
        {group !== undefined && <Divider />}
        {options.map((option) => (
          <PickerOption key={option} testId={`${testId}-option-${option}`} checked={on.has(option)} label={optionLabel(option)} onClick={() => onChange(toggle(current, option))} />
        ))}
      </Menu>
    </>
  )
}

/** The identity columns as the Columns picker's group: ticked while drawn, hidden by a click. */
function useIdentityGroup(prefs: GearPrefs): PickerGroup {
  const { hidden, setHidden } = prefs
  return useMemo<PickerGroup>(
    () => ({
      options: HIDEABLE_COLUMNS,
      optionLabel: columnName,
      on: new Set(HIDEABLE_COLUMNS.filter((k) => !hidden.includes(k))),
      onToggle: (key) => setHidden(toggleHiddenColumn(hidden, key as GearHideableKey)),
      reset: () => setHidden([...DEFAULT_HIDDEN_COLUMNS])
    }),
    [hidden, setHidden]
  )
}

/** Fit columns: the gear table inside the list box, every drawn column fitted and stored at once. */
function fitColumns(prefs: GearPrefs, scrollRef: RefObject<HTMLDivElement | null>): void {
  const table = scrollRef.current?.querySelector<HTMLTableElement>('[data-testid="gear-table"]')
  if (table) prefs.setWidths(fitTableWidths(table))
}

/**
 * THE SHAPE CHIPS ON THE COUNT LINE (JOS-297; moved here from GearView.tsx on 2026-12-10): the two
 * pickers, the drop trio's switch and Fit columns.
 *
 * The columns picker's FALLBACK is the derived seed as it stands right now, so opening it while
 * nothing is chosen shows exactly the columns on screen ticked, and the first click promotes that
 * list rather than replacing it. Its GROUP is the identity columns (owner, 2026-12-10: "hide any
 * column"): Wish list, Owned, Source, Slot, Classes, Zone, Level and Mob tick off and on above the stats, and its
 * reset returns them to the default hidden set (Source and Classes) with the derived stats. The chip's count stays the stat columns.
 */
export function ShapePickers({
  prefs,
  columns,
  scrollRef
}: {
  prefs: GearPrefs
  columns: readonly GearColumn[]
  /** the list box the table lives in — what Fit columns measures */
  scrollRef: RefObject<HTMLDivElement | null>
}): JSX.Element {
  const seed = useMemo(() => columns.map((c) => c.key), [columns])
  const group = useIdentityGroup(prefs)
  const drops = dropColsShown(prefs.hidden)
  return (
    <>
      <GearPicker
        label="Columns"
        testId="gear-columns"
        hint="Which columns the table draws. Every one of them sorts."
        options={PICKABLE_COLUMNS}
        optionLabel={columnLabel}
        chosen={prefs.columns}
        fallback={seed}
        resetLabel="Show every column; stats follow the sort"
        toggle={toggleColumn}
        onChange={prefs.setColumns}
        group={group}
      />
      <GearPicker
        label="Filters"
        testId="gear-filters"
        hint="Which filter controls the toolbar shows. A hidden control stops filtering."
        options={GEAR_CONTROLS}
        optionLabel={(c) => GEAR_CONTROL_LABEL[c]}
        chosen={prefs.controls}
        fallback={GEAR_CONTROLS}
        resetLabel="Show every filter"
        toggle={toggleControl}
        onChange={prefs.setControls}
      />
      {/* The Zone / Level / Mob trio's switch (fork decision, kaltinril 2026-08-15) — beside the other two shape
          chips because it is a shape choice too: it narrows nothing, it only draws or does not. It writes the
          Columns picker's own ticks for the three (owner, 2026-12-16), so the two always agree. */}
      <FilterChip
        label="Drop columns"
        on={drops}
        onChange={(on) => prefs.setHidden(withDropCols(prefs.hidden, on))}
        title="Show or hide the Zone, Level and Mob columns together. Columns has each one on its own."
        testId="gear-drops-toggle"
      />
      {/* FIT COLUMNS (owner, 2026-12-10: no more "14 different columns 1 at a time"): every drawn
          column's grip double-clicked at once, and the stored widths replaced by the answer. */}
      <Button
        size="small"
        variant="outlined"
        data-testid="gear-fit-columns"
        title="Size every column to its header and the rows on screen"
        onClick={() => fitColumns(prefs, scrollRef)}
        sx={{ flexShrink: 0, py: 0 }}
      >
        Fit columns
      </Button>
    </>
  )
}
