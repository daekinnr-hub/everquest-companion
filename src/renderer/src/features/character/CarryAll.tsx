// ============================================================================
// character/CarryAll — EVERYTHING YOU CARRY (JOS-327): the whole dump, searchable.
// ============================================================================
//
// The grid above this table draws twenty-four cells. The file it draws them from lists a hundred
// and twenty-three things on the owner's own character — bags, bank, the tradeskill depot, thirty
// seven key-ring rows — and every one of them was parsed, counted into `heldCounts` and then never
// shown to the person who typed `/outputfile inventory`. This is that list, and nothing else.
//
// READ-ONLY, DELIBERATELY. No stars, no "add to plan", no upgrade simulation, no row click: this one
// answers "what do I have and where did I put it". What each item is FOR, the link to its page and the
// keep and junk marks are the Inventory tab's (2026-12-16), which the line beside the title opens. Both
// draw the one table (inventory/CarryTable.tsx) and the one kind of button row (inventory/CountChips.tsx).
//
// ---------------------------------------------------------------------------
// TWO CONTROLS, ONE AXIS EACH
// ---------------------------------------------------------------------------
// The box asks WHAT (a substring of the item's name) and the chips ask WHERE (which lane of
// `shared/carryAll.ts` the row is in). The split is why the search key is the name alone — folding
// the location in was measured and made `ring` match all thirty-seven `KeyRing` rows, which is not
// what anybody typing `ring` wants. See the carryAll header for the lanes themselves, including
// why an empty one has no chip.
//
// THE CHIP CHOICE IS PERSISTED AND THE QUERY IS NOT, and that is the standing law rather than a
// coin toss: a view unmounts on every tab switch, so anything the user set ON PURPOSE lives in a
// renderer pref (JOS-90/97/116). A lane is a choice you make and keep; a half-typed search is not,
// and a box that greeted you with last week's query would be a worse surface, not a better one. The
// stored lane DEGRADES rather than errors (JOS-105): a value naming a lane this dump has no rows
// for simply reads as "All".
//
// …AND JOS-329 FOUND THE HOLE IN THAT SENTENCE, WITHOUT CHANGING WHAT IT ARGUES. "Persisted" and
// "not persisted" were being treated as the only two options, so the query was thrown away by every
// TAB SWITCH as well as by every launch — and the first of those was never the intent. The argument
// above is about what a NEW SESSION should open on, and it survives intact; what it needed was a
// second tier to be true in. The query is on the SESSION tier now (`gear/areaMemory.ts`, whose rule
// this paragraph is the original statement of): it comes back when you step to another module and
// return, and it is gone when you next launch the app, which is exactly what the sentence above
// asks for. The lane is unchanged, on the restart tier, under its own key.

import { type JSX, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react'
import { Link, Paper, Stack, TableCell, TextField, Typography } from '@mui/material'
import type { CarryAll as CarryAllData, CarryRow } from '@shared/carryAll'
import { normalizeQuery } from '../../lib/search'
import { useRememberedSearch } from '../gear/useAreaMemory'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ClearFilters } from '../../lib/ClearFilters'
import { CARRY_NAME_EXTRA, CarryNameCell, CarryTable, type CarryColumn } from '../inventory/CarryTable'
import { CountChips } from '../inventory/CountChips'

type CarryCol = 'name' | 'location' | 'count'
// The rows start in the file's own order (bag by bag); a third click on a column returns to it.
const SORT: ColumnSortSpec<CarryCol> = { keys: ['name', 'location', 'count'], initial: null, natural: namesUpNumbersDown<CarryCol>(['name', 'location']) }
const carryValue = (r: CarryRow, k: CarryCol): SortValue => r[k]

/** Where the chip choice is remembered. Renderer-only and machine-local, like `eq.view`. */
const LANE_KEY = 'eq.character.carryLane'

/** What it is, where the file says it is, and how many. */
const COLUMNS: readonly CarryColumn<CarryRow, CarryCol>[] = [
  { id: 'name', label: 'Item', kind: 'name', sortable: true, max: 440, extra: CARRY_NAME_EXTRA, cell: (r) => r.name, draw: (r) => <CarryNameCell shown={r.name} item={r.name} /> },
  {
    id: 'location',
    label: 'Location',
    kind: 'text',
    sortable: true,
    size: 12,
    cell: (r) => r.location,
    draw: (r) => (
      <TableCell sx={{ color: 'text.secondary', fontSize: 12 }} title={r.location}>
        {r.location}
      </TableCell>
    )
  },
  { id: 'count', label: 'Count', kind: 'number', align: 'right', sortable: true, cell: (r) => String(r.count), draw: (r) => <TableCell align="right">{r.count}</TableCell> }
]

/** The remembered lane, validated against the lanes THIS dump produced (see the header). */
function loadLane(lanes: CarryAllData['lanes']): string | null {
  const stored = localStorage.getItem(LANE_KEY)
  return stored !== null && lanes.some((l) => l.id === stored) ? stored : null
}

export default function CarryAll({ carry, onOpenInventory }: { carry: CarryAllData; onOpenInventory: () => void }): JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useRememberedSearch('eq.character.search', 'character')
  // The initializer runs once, on mount — which is once per character rebuild, since the whole tab
  // is keyed on it. A dump that changes under a mounted tab keeps whatever lane is on screen.
  const [lane, setLane] = useState<string | null>(() => loadLane(carry.lanes))
  const deferred = useDeferredValue(text)

  const pickLane = useCallback((id: string | null) => {
    setLane(id)
    if (id === null) localStorage.removeItem(LANE_KEY)
    else localStorage.setItem(LANE_KEY, id)
  }, [])

  const sort = useColumnSort(TABLE_SORT_KEYS.carryAll, SORT)
  const rows = useMemo(() => {
    const q = normalizeQuery(deferred)
    // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 3: no served view source answers this yet, so the renderer still derives CarryRow. Becomes a view descriptor when the source lands.
    const kept = carry.rows.filter(
      (r) => (lane === null || r.lane === lane) && (q === '' || r.searchKey.includes(q))
    )
    return sortByColumn(kept, sort.sort, carryValue, (r) => r.name)
  }, [carry.rows, lane, deferred, sort.sort])

  return (
    <Paper
      variant="outlined"
      data-testid="character-carry"
      // `flex: 1 0 360px` PLUS `minHeight: 0`, and every term of that is load-bearing on a page
      // whose height is not clamped (CharacterView's header explains why it is not).
      //
      //   360px BASIS — the panel's hypothetical height, which is what makes it independent of the
      //     data. A flex item's hypothetical size is its CONTENT height when the basis is `auto`,
      //     and this panel's content is a 123-row table: measured, that produced a 5368px page.
      //   grow 1     — a tall window has free space after the sheet, and the ledger should have it.
      //   shrink 0   — a short one does not, and the floor is the whole point.
      //   minHeight 0 — a flex item's `min-height` defaults to `auto`, i.e. its content, which
      //     would quietly undo the basis. This is the same clause every windowed box in the app
      //     carries and the same one whose absence is always the bug.
      sx={{ p: 1, display: 'flex', flexDirection: 'column', flex: '1 0 360px', minHeight: 0 }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ alignItems: { md: 'center' }, mb: 0.75 }}>
        <Typography variant="subtitle2" sx={{ flexShrink: 0 }}>
          Everything you carry
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary', flexShrink: 0 }}>
          What each item is for:{' '}
          <Link component="button" variant="caption" data-testid="character-carry-open-inventory" onClick={onOpenInventory} sx={{ verticalAlign: 'baseline' }}>
            Inventory tab
          </Link>
        </Typography>
        <TextField
          size="small"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
          }}
          placeholder="Search items"
          slotProps={{ htmlInput: { 'data-testid': 'character-carry-search' } }}
          sx={{ width: { xs: '100%', md: 220 } }}
        />
        <ClearFilters view="character" />
        <CountChips label="Where it is" chips={carry.lanes} value={lane} onPick={pickLane} testId="character-carry-chip" all={{ label: 'All', count: carry.rows.length }} />
        {/* The count is the honest answer to "is the box doing anything" — and the number the e2e
            reads, because a windowed table's mounted row count is a fact about the viewport. */}
        <Typography
          variant="caption"
          data-testid="character-carry-count"
          sx={{ color: 'text.secondary', ml: { md: 'auto' }, flexShrink: 0 }}
        >
          {rows.length} of {carry.rows.length}
        </Typography>
      </Stack>

      <CarryTable testId="character-carry" rows={rows} columns={COLUMNS} flex="name" widthsKey={TABLE_WIDTH_KEYS.carryAll} sort={sort} rowKey={(r) => r.line} lane={(r) => r.lane} scrollRef={scrollRef} />
    </Paper>
  )
}
