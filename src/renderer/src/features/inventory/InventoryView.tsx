// inventory/InventoryView.tsx — THE INVENTORY TAB (fork #34, manlaan 2026-12-15: "something like the loot
// window, but listing only items in your inventory and/or bank ... to help identify things to keep/destroy";
// the owner, 2026-12-16: "list the items, if it's in bank bag, dragon horde, tradeskill, equipment, or inventory
// bags"; requirements/inventory.md). What the newest export lists, what each item is for, and the player's own
// keep and junk marks. heldItems.ts has the rules; this file draws.
//
// Every filter is a button with its count. The place and use buttons and the search are the session's
// (`useFilterState`: Back and a tab switch find them as left, Clear filters empties them); the columns and the
// sort outlive a restart.

import { type JSX, type MouseEvent, useCallback, useDeferredValue, useMemo, useRef } from 'react'
import { Box, TableCell, Typography } from '@mui/material'
import { ITEM_USES, ITEM_USE_LABEL } from '@shared/itemUse'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS } from '@shared/tableSort'
import type { NavBack } from '../../appRouting'
import { AreaTitle } from '../../components/AreaTitle'
import OutputKindLine from '../../components/OutputKindLine'
import { ClearFilters } from '../../lib/ClearFilters'
import { GameCommand } from '../../lib/GameCommand'
import { OriginBack } from '../../lib/OriginBack'
import { SearchField } from '../../lib/SearchField'
import { TagChip } from '../../lib/TagChip'
import { useFilterState, useHistoryScroll } from '../../lib/useViewHistory'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { RESET_WIDTHS_LABEL, useColumnWidths } from '../../lib/useColumnResize'
import { useRawPref } from '../combat/useCombatPrefs'
import GearPicker from '../gear/GearPickers'
import { toggleInOrder } from '../gear/gearPrefs'
import { epicChipLabel } from '../loot/KnowledgeBadge'
import { CARRY_NAME_EXTRA, CarryNameCell, CarryTable, type CarryColumn } from './CarryTable'
import { CountChips, type CountChip } from './CountChips'
import {
  cellText,
  cellTitle,
  defaultHeldColumns,
  filterHeld,
  HELD_COLUMN_LABEL,
  HELD_COLUMNS,
  isPriceColumn,
  placeName,
  SOCKET_LANE,
  type HeldCol,
  type HeldColumn,
  type HeldView,
  type JudgedItem,
  type UseFilter
} from './heldItems'
import { ItemUseTags } from './ItemUseTags'
import { tagPieces } from './usedForCell'
import type { HeldMark, KeepMarks } from './keepMarks'
import { useHeldItems } from './useHeldItems'
import { PRICE_EXTRA, PriceCell } from './PriceCell'
import type { PriceColumn } from '@shared/itemPrice'
import { CURRENCY_LANE } from '@shared/currencyPlace'
import { CURRENCY_COLUMNS, INVENTORY_COLUMNS, inventoryColumnLabel, inventorySortValue, isCurrencyColumn, readInventoryColumns, withCurrencyCells, type InventoryCol, type InventoryColumn } from './currencyColumns'
import { CurrencyPasteBar } from './CurrencyPasteBar'
import { loadoutsColumn, LoadoutGearChip, LoadoutsNote } from './LoadoutGear'
import { PendingExports } from './PendingExports'
import { hasFiledGear, type LoadoutGearState } from '@shared/loadoutGear'
import { useCurrencyItems } from './useCurrencyItems'

/** Which columns the table draws: a display choice, kept across restarts. */
const COLUMNS_KEY = 'eq.inventory.columns'

/** The export's order until a header is pressed, and again on its third press. */
const SORT: ColumnSortSpec<InventoryCol> = {
  keys: ['name', ...HELD_COLUMNS, ...CURRENCY_COLUMNS, 'mark'],
  initial: null,
  natural: namesUpNumbersDown<InventoryCol>(['name', 'use', 'where', 'spot', 'slot', 'stats', 'era', 'drops', 'flags', 'from', 'mark'])
}

const RIGHT: ReadonlySet<HeldCol> = new Set(['count', 'ac'])
const MAX_PX: Partial<Record<HeldCol, number>> = { name: 380, use: 380, spot: 240, stats: 420, drops: 300, flags: 300 }

/**
 * A word column fits its TYPICAL cell, not its longest (owner, 2026-12-17, on Where sized for the 95 "In <item>" socket
 * rows of 1,389 and Count and Mark pushed off a 1100 px window: "do we really need that min width here?"; "as SMALL and
 * SHORT as possible, without sacrificing UI/UX and information"). The long tail is cut short with the whole of it on
 * hover. Numbers fit every cell.
 */
const TYPICAL = 0.9

const EXPORT_WHY = 'This list is your last export. What you looted, sold or moved since is not in it.'

/** A plain column: its words, cut short with the whole of them on hover. */
function textColumn(id: HeldColumn): CarryColumn<JudgedItem, HeldCol> {
  return {
    id,
    label: HELD_COLUMN_LABEL[id],
    kind: RIGHT.has(id) ? 'number' : 'text',
    sortable: true,
    size: 13,
    max: MAX_PX[id],
    ...(RIGHT.has(id) || id === 'count' ? {} : { cover: TYPICAL }),
    ...(RIGHT.has(id) ? { align: 'right' as const } : {}),
    cell: (it) => cellText(it, id),
    draw: (it) => (
      <TableCell align={RIGHT.has(id) ? 'right' : undefined} title={cellTitle(it, id)} sx={{ fontSize: 13, ...(id === 'count' ? {} : { color: 'text.secondary' }) }}>
        {cellText(it, id)}
      </TableCell>
    )
  }
}

const NAME_COLUMN: CarryColumn<JudgedItem, HeldCol> = {
  id: 'name',
  label: HELD_COLUMN_LABEL.name,
  kind: 'name',
  sortable: true,
  max: MAX_PX.name,
  cover: 0.95,
  extra: CARRY_NAME_EXTRA,
  cell: (it) => it.name,
  draw: (it) => <CarryNameCell shown={it.name} item={it.item} />
}

/**
 * Used for takes a wide window's spare room before the Item name, toward its longest words (owner, 2026-12-17, at a
 * wide window: "things are cut off"). Its tags are never cut at any width (`tagPieces`).
 */
const ROOMY: readonly InventoryCol[] = ['use']

/**
 * The narrowest the Item name gives itself down to in a narrow window, so the whole tags and the default columns still
 * fit 1100 px without a sideways scroll (owner, 2026-12-17): a cut name keeps its hover card, a cut tag said nothing.
 */
const NAME_GIVES_TO_PX = 200

const USE_COLUMN: CarryColumn<JudgedItem, HeldCol> = {
  id: 'use',
  label: HELD_COLUMN_LABEL.use,
  kind: 'chip',
  sortable: true,
  max: MAX_PX.use,
  cover: TYPICAL,
  cell: (it) => tagPieces(it, (i) => epicChipLabel(i.epics)),
  draw: (it) => (
    <TableCell data-testid="inventory-use">
      <ItemUseTags it={it} />
    </TableCell>
  )
}

const MARKS: readonly { mark: HeldMark; label: string; color: 'success' | 'error'; on: string; off: string }[] = [
  { mark: 'keep', label: 'Keep', color: 'success', on: 'Marked keep. Press to take the mark off.', off: 'Mark it to keep. Only a note: the app never touches the item.' },
  { mark: 'junk', label: 'Junk', color: 'error', on: 'Marked junk. Press to take the mark off.', off: 'Mark it as junk. Only a note: the app never sells or destroys it.' }
]

/** Keep and Junk on one row. A socket's content has none: it goes with the item it is in. */
function MarkButtons({ it, keep }: { it: JudgedItem; keep: KeepMarks }): JSX.Element | null {
  if (it.lane === SOCKET_LANE || it.lane === CURRENCY_LANE) return null
  return (
    <>
      {MARKS.map((m) => {
        const on = it.mark === m.mark
        return (
          <TagChip
            key={m.mark}
            label={m.label}
            color={on ? m.color : 'default'}
            variant={on ? 'filled' : 'outlined'}
            disabled={keep.blocked !== null}
            aria-pressed={on}
            title={on ? m.on : m.off}
            data-testid={`inventory-mark-${m.mark}`}
            onClick={(e: MouseEvent) => {
              e.stopPropagation()
              keep.press(it.item, m.mark)
            }}
            sx={{ mr: 0.5 }}
          />
        )
      })}
    </>
  )
}

/** One price column, its source in its header (shared/itemPrice.ts); Manual types his own price (PriceCell.tsx). */
function priceColumn(col: PriceColumn, setPrice: (name: string, price: number | null) => void): CarryColumn<JudgedItem, HeldCol> {
  return {
    id: col,
    label: HELD_COLUMN_LABEL[col],
    kind: 'number',
    sortable: true,
    size: 13,
    align: 'right',
    ...(col === 'manual' ? { extra: PRICE_EXTRA } : {}),
    cell: (it) => cellText(it, col),
    draw: (it) => <PriceCell it={it} col={col} onSet={setPrice} />
  }
}

/** The table's columns for the picker's choice: the name, the chosen ones, then the marks. */
function useColumns(chosen: readonly HeldColumn[], keep: KeepMarks, setPrice: (name: string, price: number | null) => void, gear: LoadoutGearState): readonly CarryColumn<JudgedItem, HeldCol>[] {
  return useMemo(
    () => [
      NAME_COLUMN,
      ...chosen.map((c) => (c === 'use' ? USE_COLUMN : c === 'loadouts' ? loadoutsColumn(gear, Date.now()) : isPriceColumn(c) ? priceColumn(c, setPrice) : textColumn(c))),
      {
        id: 'mark' as const,
        label: HELD_COLUMN_LABEL.mark,
        kind: 'control' as const,
        sortable: true,
        // two 18 px tags, "Keep" and "Junk", and their 4 px gaps
        extra: 84,
        draw: (it: JudgedItem) => (
          <TableCell>
            <MarkButtons it={it} keep={keep} />
          </TableCell>
        )
      }
    ],
    [chosen, keep, setPrice, gear]
  )
}

/** No export yet: the one thing to type. */
function NoExport(): JSX.Element {
  return (
    <Typography variant="body2" data-testid="inventory-none" sx={{ color: 'text.secondary' }}>
      Type <GameCommand cmd="/outputfile inventory" /> in EverQuest and everything you hold is listed here. Open your bank, Dragon&apos;s Hoard and tradeskill depot first: the game
      leaves out what is closed.
    </Typography>
  )
}

const USE_TITLE: Partial<Record<UseFilter, string>> = {
  none: 'Its wiki page gives it no quest, recipe, effect or slot',
  nopage: 'The wiki pages this app has do not include it',
  keep: 'Items you marked Keep',
  junk: 'Items you marked Junk. The app never sells or destroys anything',
  loadout: 'Items one of your loadouts had equipped in the last export you filed under it'
}

/** `loadouts`: an export is filed under a loadout or its button is pressed, so the button shows (fork #43). */
function useChips(view: HeldView, judged: boolean, loadouts: boolean): { places: CountChip[]; uses: CountChip[] } {
  return useMemo(() => {
    const mine = (u: UseFilter): boolean => u === 'keep' || u === 'junk' || u === 'loadout'
    const counted = (u: UseFilter): number | null => (judged || mine(u) ? (view.uses.get(u) ?? 0) : null)
    const chip = (u: UseFilter, label: string): CountChip => ({ id: u, label, count: counted(u), title: USE_TITLE[u] })
    return {
      places: view.places.map((p) => ({ id: p.id, label: placeName(p.id), count: p.count })),
      uses: [...ITEM_USES.map((u) => chip(u, ITEM_USE_LABEL[u])), chip('keep', 'Marked keep'), chip('junk', 'Marked junk'), ...(loadouts ? [chip('loadout', 'Equipped in a loadout')] : [])]
    }
  }, [view, judged, loadouts])
}

export default function InventoryView({ nav, onOpenLoot }: { nav: NavBack; onOpenLoot: (item: string) => void }): JSX.Element {
  const { items: held, ready, exported, judged, keep, setPrice, gear, classesOf } = useHeldItems()
  const filed = hasFiledGear(gear.state)
  const fallback = defaultHeldColumns(filed)
  // the currency window's items and the tokens: a place of their own, counted everywhere (useCurrencyItems.ts)
  const currencies = useCurrencyItems()
  const items = useMemo(() => [...held, ...currencies.items], [held, currencies.items])
  const [query, setQuery] = useFilterState('inventory', 'query', '')
  const [place, setPlace] = useFilterState<string | null>('inventory', 'place', null)
  const [use, setUse] = useFilterState<UseFilter | null>('inventory', 'use', null)
  const [stored, setStored] = useRawPref(COLUMNS_KEY)
  // The table's dragged widths: the table reads them, the Columns picker forgets them (one key, two readers in step).
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.inventory)
  const chosen = useMemo(() => readInventoryColumns(stored), [stored])
  const picked = chosen ?? fallback
  const sort = useColumnSort(TABLE_SORT_KEYS.inventory, SORT)
  const scrollRef = useRef<HTMLDivElement>(null)
  const typed = useDeferredValue(query)

  // A place this export has no rows for (the hoard was closed this time) lists everywhere instead of nothing.
  const here = place !== null && items.some((it) => it.lane === place) ? place : null
  const view = useMemo(() => filterHeld(items, { query: typed, place: here, use }), [items, typed, here, use])
  const rows = useMemo(() => sortByColumn(view.shown, sort.sort, inventorySortValue, (it) => it.name), [view, sort.sort])
  const itemColumns = useColumns(
    useMemo(() => picked.filter((c): c is HeldColumn => !isCurrencyColumn(c)), [picked]),
    keep,
    setPrice,
    gear.state
  )
  const columns = useMemo(() => withCurrencyCells(itemColumns, picked.filter(isCurrencyColumn), currencies.never), [itemColumns, picked, currencies.never])
  // The button stays while it is pressed, so a filter left on after the last loadout is forgotten (or on a character
  // with none) is never an empty list with nothing on screen saying why (AGENTS.md, NOTHING IS HIDDEN).
  const chips = useChips(view, judged, filed || use === 'loadout')
  useHistoryScroll('inventory', 'scroll', scrollRef, rows.length > 0)
  const open = useCallback((it: JudgedItem) => onOpenLoot(it.item), [onOpenLoot])

  return (
    <Box data-testid="inventory-view" sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%', minHeight: 0, p: 0.5 }}>
      <AreaTitle title="Inventory" caption="Everything you hold and what each item is for." start={<OriginBack nav={nav} testId="inventory-back" />} />
      {exported && <OutputKindLine kind="inventory" why={EXPORT_WHY} testId="inventory-outputfile" />}
      {ready && !exported && <NoExport />}
      {(exported || currencies.items.length > 0) && (
        <>
          {/* One row each, so a count that grows or a Clear filters that appears moves no button. */}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, flexShrink: 0 }}>
            <SearchField
              query={query}
              onChange={setQuery}
              placeholder="Search item, quest or mob"
              ariaLabel="Search item, quest or mob"
              testid="inventory-search"
              clearTestid="inventory-search-clear"
              clearLabel="Clear the search"
              sx={{ width: 300 }}
            />
            <ClearFilters view="inventory" />
            <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1 }}>
              <LoadoutGearChip gear={gear} />
              <GearPicker
                label="Columns"
                testId="inventory-columns"
                hint="Which columns the table draws. Every one of them sorts."
                options={INVENTORY_COLUMNS}
                optionLabel={(c: InventoryColumn) => inventoryColumnLabel(c)}
                chosen={chosen}
                fallback={fallback}
                resetLabel={filed ? 'Back to Used for, Where, Count, Vendor, Manual and Equipped in' : 'Back to Used for, Where, Count, Vendor and Manual'}
                toggle={(base, c) => toggleInOrder(INVENTORY_COLUMNS, base, c)}
                onChange={(next) => setStored(next === null ? null : JSON.stringify(next))}
                action={{ label: RESET_WIDTHS_LABEL, testId: 'inventory-reset-widths', disabled: !widths.resized, onClick: widths.resetAll }}
              />
              <Typography variant="caption" data-testid="inventory-count" sx={{ color: 'text.secondary' }}>
                {rows.length} of {items.length}
              </Typography>
            </Box>
          </Box>
          <CountChips label="Where it is" chips={chips.places} value={here} onPick={setPlace} testId="inventory-place" all={{ label: 'Everywhere', count: view.everywhere }} />
          <CountChips label="What it is for" chips={chips.uses} value={use} onPick={(id) => setUse(id as UseFilter | null)} testId="inventory-use-chip" />
          {here === CURRENCY_LANE && <CurrencyPasteBar never={currencies.never} />}
          <PendingExports gear={gear} classesOf={classesOf} />
          {filed && <LoadoutsNote />}
          <CarryTable
            testId="inventory"
            rows={rows}
            columns={columns}
            flex="name"
            roomy={ROOMY}
            flexFloor={NAME_GIVES_TO_PX}
            widthsKey={TABLE_WIDTH_KEYS.inventory}
            resetInMenu
            sort={sort}
            rowKey={(it) => it.id}
            lane={(it) => it.lane}
            scrollRef={scrollRef}
            onOpen={open}
            dim={(it) => it.mark === 'junk'}
          />
        </>
      )}
    </Box>
  )
}
