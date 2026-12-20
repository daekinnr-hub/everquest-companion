// GEAR TAB — the table's HEADERS and the column choices of 2026-12-10 (owner): hide any column,
// fit every width in one click, centred headers that are never cut off, and short header words.
//
// Pure model only (`gearHeaders.ts`, `gearColumns.ts`, `gearPrefs.ts`): no DOM, no React, no
// storage. What the DOM adds is measured by the e2e (`tests/e2e/gear.e2e.mts`); what is pinned here
// is every number and every rule those screens are built from.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  HEADER_PAD_PX,
  SORT_ARROW_PX,
  columnMaxPx,
  columnName,
  dragColumnPx,
  fitAllWidths,
  fitColumnPx,
  gripSeedWidths,
  headerFullName,
  headerLabel,
  headerMinPx,
  headerTextPx,
  headerTitle,
  statedColumnPx
} from '../src/renderer/src/features/gear/gearHeaders'
import {
  DROP_COLUMNS,
  HIDEABLE_COLUMNS,
  PICKABLE_COLUMNS,
  columnLabel,
  columnsFor,
  defaultColumnPx,
  gearColumnIds,
  sortWithin
} from '../src/renderer/src/features/gear/gearColumns'
import {
  GEAR_WIDTH_MIN,
  sanitizeHiddenColumns,
  sanitizeWidths,
  toggleHiddenColumn
} from '../src/renderer/src/features/gear/gearPrefs'
import type { GearSortKey } from '../src/renderer/src/features/gear/gearFilter'

/** Every column id the table can draw: Item, the identity five, the drop trio, every stat. */
const EVERY_ID: readonly string[] = [...gearColumnIds([], true), ...PICKABLE_COLUMNS]

test('the header labels map: FR CR MR DR PR VR, Wish, Own, ATK - and each keeps its full name as a hover title', () => {
  const short: Record<string, [string, string]> = {
    SV_FIRE: ['FR', 'Save vs Fire'],
    SV_COLD: ['CR', 'Save vs Cold'],
    SV_MAGIC: ['MR', 'Save vs Magic'],
    SV_DISEASE: ['DR', 'Save vs Disease'],
    SV_POISON: ['PR', 'Save vs Poison'],
    SV_VOID: ['VR', 'Save vs Void'],
    wish: ['Wish', 'Wish list'],
    owned: ['Own', 'Owned'],
    ATTACK: ['ATK', 'Attack']
  }
  for (const [id, [label, full]] of Object.entries(short)) {
    assert.equal(headerLabel(id), label, `${id} reads ${label}`)
    assert.equal(headerFullName(id), full, `${id} says "${full}" on hover`)
    assert.equal(headerTitle(id), full)
    // The Columns picker names a shortened column in full.
    assert.equal(columnName(id), full)
  }
  // The headers the app already had short stay exactly as they were, with no tooltip to add.
  for (const [id, label] of Object.entries({ STR: 'STR', STA: 'STA', AGI: 'AGI', DEX: 'DEX', WIS: 'WIS', INT: 'INT', CHA: 'CHA', HP: 'HP', MP: 'MP', AC: 'AC', RATIO: 'Ratio', BIS: 'BEST' })) {
    assert.equal(headerLabel(id), label)
    assert.equal(headerFullName(id), undefined, `${id} is not shortened`)
  }
  assert.equal(headerLabel('name'), 'Item')
  assert.equal(headerLabel('source'), 'Source')
  assert.equal(headerLabel('zoneLevel'), 'Level')
  assert.equal(headerTitle('slot'), undefined, 'a plain header carries no empty tooltip')
  // A column's own explanation follows its full name.
  assert.equal(headerTitle('wish', 'Add to or remove from the wish list'), 'Wish list. Add to or remove from the wish list')
  assert.equal(headerTitle('source', 'How you get it'), 'How you get it')
})

test('only the HEADER is shortened: the stat keys and columnLabel (the picker, the Void motes tab) keep their words', () => {
  assert.equal(columnLabel('SV_FIRE'), 'SV FIRE')
  assert.equal(columnLabel('SV_DISEASE'), 'SV DISEASE')
  assert.equal(columnLabel('ATTACK'), 'ATTACK')
  assert.ok(PICKABLE_COLUMNS.includes('SV_FIRE') && PICKABLE_COLUMNS.includes('ATTACK'), 'the keys are unchanged')
  // Stored widths are keyed by the column id, so a width saved before the rename still applies.
  assert.deepEqual(sanitizeWidths({ SV_FIRE: 60, wish: 80, owned: 120 }), { SV_FIRE: 60, wish: 80, owned: 120 })
})

test('a header`s minimum width holds its label, the sort arrow and the padding - and nothing states a width under it', () => {
  // The arithmetic, on one label: the text estimate plus the arrow plus both paddings, rounded up.
  assert.equal(headerTextPx('AC'), 21)
  assert.equal(headerMinPx('AC'), Math.ceil(21 + SORT_ARROW_PX + 2 * HEADER_PAD_PX))
  // 4 a side since 2026-12-14 (was 6, 53 px): the default Gear set fits a 1280 px window
  assert.equal(headerMinPx('AC'), 49)
  assert.equal(headerMinPx('SV_FIRE'), headerMinPx('AC'), 'FR is as narrow as AC')
  // Wider words need more: "Classes" is wider than "Slot", "STA" wider than "AC".
  assert.ok(headerMinPx('classes') > headerMinPx('slot'))
  assert.ok(headerMinPx('STA') > headerMinPx('AC'))
  // The short save is far under the pixel default the long one ("SV DISEA" cut off) was squeezed into.
  assert.ok(headerMinPx('SV_DISEASE') < defaultColumnPx('SV_DISEASE'))
  for (const id of EVERY_ID) {
    const floor = headerMinPx(id)
    assert.ok(floor >= GEAR_WIDTH_MIN, `${id}: never under the drag clamp`)
    assert.ok(floor >= headerTextPx(headerLabel(id)) + SORT_ARROW_PX + 2 * HEADER_PAD_PX, `${id}: the whole header fits`)
    // A stored width below the floor is drawn AT the floor; a wider one is kept as stored.
    assert.equal(statedColumnPx(id, { [id]: 10 }), floor, `${id}: a too-narrow stored width is raised`)
    assert.equal(statedColumnPx(id, { [id]: floor + 40 }), Math.min(floor + 40, columnMaxPx(id)), `${id}: a wide stored width stands, up to the column's max`)
    assert.equal(statedColumnPx(id, { [id]: 5000 }), columnMaxPx(id), `${id}: never over its max (owner, 2026-12-12)`)
    // No stored width: the pixel default, still never under the floor.
    assert.equal(statedColumnPx(id, null), Math.min(columnMaxPx(id), Math.max(defaultColumnPx(id), floor)))
    // ...or the column's measured fit when the table has one.
    assert.equal(statedColumnPx(id, null, floor + 3), Math.min(columnMaxPx(id), floor + 3))
    // The drag stops at the floor.
    assert.equal(dragColumnPx(id, 0), floor, `${id}: a drag cannot go under the header`)
    assert.equal(dragColumnPx(id, floor + 7.4), Math.min(floor + 7, columnMaxPx(id)))
    assert.equal(dragColumnPx(id, 5000), columnMaxPx(id), `${id}: a drag stops at the max`)
  }
})

test('the fit-all width computation: every drawn column fitted at once, the header floor under the cells', () => {
  const cell = (content: number, padding: number): { content: number; padding: number } => ({ content, padding })
  // A stat column whose numbers are narrower than its header fits to the HEADER.
  assert.equal(fitColumnPx('AC', [cell(14, 16)]), headerMinPx('AC'))
  // A column whose cells are wider fits to the widest cell plus THAT cell's padding.
  assert.equal(fitColumnPx('name', [cell(200.4, 32), cell(120, 32)]), 232)
  const fitted = fitAllWidths([
    { id: 'name', cells: [cell(200.4, 32)] },
    { id: 'slot', cells: [cell(60, 32)] },
    { id: 'AC', cells: [cell(14, 16)] },
    { id: 'SV_DISEASE', cells: [cell(18, 16)] }
  ])
  assert.deepEqual(fitted, { name: 232, slot: 92, AC: headerMinPx('AC'), SV_DISEASE: headerMinPx('SV_DISEASE') })
  // The answer is a WHOLE map of what was drawn: a column not handed in has no stored width left.
  assert.equal('HP' in fitted, false)
  // Same measures, same answer: a second Fit columns lands where the first did.
  assert.deepEqual(fitAllWidths([{ id: 'name', cells: [cell(200.4, 32)] }]), fitAllWidths([{ id: 'name', cells: [cell(200.4, 32)] }]))
  assert.deepEqual(fitAllWidths([]), {})
})

test('a second double-click fit lands where the first did, in a table the pane stretches (e2e red 2026-12-12)', () => {
  // A pixel-mode table narrower than its pane is STRETCHED: `tableLayout: fixed` with `minWidth`
  // hands the surplus to every column in proportion. So the drawn widths are not the stated ones,
  // and a gesture that re-seeds every column from the DOM states the stretched widths back: the
  // Item column fitted 294 -> 216 drawn (204 stated), and the second fit drew 207.
  // What the table draws for a stored map: each column at its stated px (never under its header),
  // stretched in proportion when the set is narrower than the pane.
  const stretch = (map: Record<string, number>, pane: number): Record<string, number> => {
    const stated = Object.keys(map).map((id): [string, number] => [id, statedColumnPx(id, map)])
    const sum = stated.reduce((a, [, px]) => a + px, 0)
    const k = Math.max(1, pane / sum)
    return Object.fromEntries(stated.map(([id, px]) => [id, px * k]))
  }
  const pane = 1000
  // Percent mode: the drawn widths ARE the layout, and fill the pane.
  const auto = { name: 294, slot: 120, AC: 60, HP: 60, mana: 60, wish: 66, owned: 60, zone: 280 }
  const fit = (seed: Record<string, number>): Record<string, number> => ({ ...seed, name: 204 })
  const first = fit(gripSeedWidths(auto, null, false))
  assert.deepEqual(first, { ...auto, name: 204 }, 'percent mode seeds from what is drawn')
  const drawn1 = stretch(first, pane)
  assert.ok(drawn1.name > 204, 'the pane stretches the stated set')
  // THE BUG: seeding from the drawn (stretched) widths drifts the second fit.
  const drifted = stretch(fit(Object.fromEntries(Object.entries(drawn1).map(([id, px]) => [id, Math.round(px)]))), pane)
  assert.notEqual(Math.round(drifted.name), Math.round(drawn1.name))
  // THE FIX: in pixel mode the seed is the STATED widths, so the same content gives the same map.
  const second = fit(gripSeedWidths(drawn1, first, true))
  assert.deepEqual(stretch(second, pane), drawn1)
  const third = fit(gripSeedWidths(stretch(second, pane), second, true))
  assert.deepEqual(third, second, 'and from then on the stored map itself stands still')
  // A column the stored map has no entry for seeds at its stated default, never its stretched draw.
  assert.equal(gripSeedWidths({ name: 300, HP: 99 }, { name: 204 }, true).HP, statedColumnPx('HP', { name: 204 }))
  // Pixel mode with no stored map (a set too wide for percentages) seeds at the stated defaults.
  assert.equal(gripSeedWidths({ slot: 131.6 }, null, true).slot, statedColumnPx('slot', null))
  assert.equal(gripSeedWidths({ slot: 131.6 }, null, false).slot, 132)
})

test('hiding a non-stat column: Slot leaves the roster, a sort on it falls to a drawn column, and the choice is stored as the HIDDEN list', () => {
  const cols = columnsFor(['AC', 'HP'], { key: 'AC', dir: 'desc' })
  const NO_DROPS = new Set<string>(DROP_COLUMNS)
  assert.deepEqual(gearColumnIds(cols, true, NO_DROPS), ['name', 'wish', 'owned', 'source', 'slot', 'classes', 'AC', 'HP'])
  assert.deepEqual(gearColumnIds(cols, true, new Set([...NO_DROPS, 'slot'])), ['name', 'wish', 'owned', 'source', 'classes', 'AC', 'HP'])
  // Every identity column can go; Item cannot (it is not in the vocabulary), nor can a stat this way.
  assert.deepEqual(gearColumnIds(cols, true, new Set(HIDEABLE_COLUMNS)), ['name', 'AC', 'HP'])
  assert.deepEqual(gearColumnIds(cols, true, new Set([...NO_DROPS, 'name', 'AC'])), ['name', 'wish', 'owned', 'source', 'slot', 'classes', 'AC', 'HP'])
  // Owned without a witness was never drawn, hidden or not.
  assert.deepEqual(gearColumnIds([], false, new Set([...NO_DROPS, 'wish'])), ['name', 'source', 'slot', 'classes'])

  // A sort on a hidden column falls to the first drawn stat, like a removed stat column's does.
  const slotSort = { key: 'slot' as GearSortKey, dir: 'asc' as const }
  assert.deepEqual(sortWithin(slotSort, cols, new Set(['slot'])), { key: 'AC', dir: 'desc' })
  assert.equal(sortWithin(slotSort, cols, new Set(['classes'])), slotSort, 'a drawn column keeps its sort, same object')
  assert.deepEqual(sortWithin(slotSort, [], new Set(['slot'])), { key: 'name', dir: 'asc' })

  // The stored list: draw order, known ids only, garbage degrades to nothing hidden.
  assert.deepEqual(sanitizeHiddenColumns(['classes', 'slot', 'slot', 'name', 'AC', 7]), ['slot', 'classes'])
  assert.deepEqual(sanitizeHiddenColumns(null), [])
  assert.deepEqual(sanitizeHiddenColumns('slot'), [])
  assert.deepEqual(toggleHiddenColumn([], 'classes'), ['classes'])
  assert.deepEqual(toggleHiddenColumn(['classes'], 'wish'), ['wish', 'classes'], 'draw order, not click order')
  assert.deepEqual(toggleHiddenColumn(['wish', 'classes'], 'wish'), ['classes'], 'a second click shows it again')
})
