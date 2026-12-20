// tableSortPolicy — EVERY TABLE SORTS (owner, 2026-12-03, standing: "all tabular grids need columns to be
// sortable always"; docs/community/agent/WORKFLOW.md, "Owner rulings that shape work").
//
// A derived sweep, not a list of tables: every renderer file that draws an MUI `<Table>` must draw a
// sortable header in the same file (`SortHeadCell`, `SortLabel` or MUI's `TableSortLabel`), or draw its
// header through one of the sortable header components named below, or be exempt here with the
// reason. A new table that arrives without sort headers turns this red. Grids that are not a
// `<Table>` (the Quests list, AA, Gather, Shopping) are not swept; the rule still binds them.
//
// No DOM and no fixture: it never skips.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const RENDERER = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'src', 'renderer', 'src')

/** A sort control drawn in the file itself. */
const SORT_CONTROL = /\b(SortHeadCell|SortLabel|TableSortLabel)\b/

/** Header components that draw sortable heads from their own file: `<Name` in a table's file counts. */
const SORTABLE_HEADS: Readonly<Record<string, string>> = {
  GearHead: 'features/gear/GearTableHead.tsx',
  FactionTableHead: 'features/factions/FactionControls.tsx',
  HeadCell: 'features/leveling/BestSpellsRows.tsx'
}

/** Tables left unsorted on purpose, each with its reason. */
const EXEMPT: Readonly<Record<string, string>> = {
  'features/macros/GameFileSend.tsx': 'the Send confirmation: a headerless list of the buttons a send changes, in page and button order',
  'features/gaps/WindowCompare.tsx': 'the <> Compare dialog: the few fields that differ, wiki against game, in the order the item window lists them',
  'features/maps/MapZoneLevelTable.tsx': 'Where to level: the order IS the ranking (fit at your level x ZEM, owner 2026-12-09), drawn like the wiki page; re-sorting by a column would hide the answer',
  'features/loot/motes/MoteStepTable.tsx': 'the mote calculator\'s steps: each row starts where the one above ends, its leftover points included (owner, 2026-12-16)',
  'features/bazaar/AuctionDetail.tsx': 'one item\'s five prices, yours, trade chat\'s and the merchant\'s, each now, over the week and predicted: a grid, not a list',
  'features/loot/motes/MoteConvert.tsx': 'the ten mote grades low to high, each made from the one above it, and a two-row before and after'
}

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return tsxFiles(p)
    return n.endsWith('.tsx') ? [p] : []
  })
}

const rel = (p: string): string => relative(RENDERER, p).replaceAll('\\', '/')

test('every <Table> in the renderer has sortable headers, or is exempt with a reason', () => {
  const bad: string[] = []
  for (const file of tsxFiles(RENDERER)) {
    const src = readFileSync(file, 'utf8')
    if (!/<Table[\s>]/.test(src)) continue
    if (SORT_CONTROL.test(src)) continue
    if (Object.keys(SORTABLE_HEADS).some((h) => new RegExp(`<${h}[\\s>/]`).test(src))) continue
    if (EXEMPT[rel(file)] !== undefined) continue
    bad.push(rel(file))
  }
  assert.deepEqual(bad, [], 'a table without sort headers: use SortHeadCell (lib/SortHeadCell.tsx) with useColumnSort, or exempt it here with the reason')
})

test('the sortable header components still sort, and every exemption still names a table', () => {
  for (const [name, file] of Object.entries(SORTABLE_HEADS)) {
    const src = readFileSync(join(RENDERER, file), 'utf8')
    assert.match(src, new RegExp(`\\b${name}\\b`), `${file} still defines ${name}`)
    assert.match(src, SORT_CONTROL, `${file} draws a sort control`)
  }
  for (const file of Object.keys(EXEMPT)) {
    assert.match(readFileSync(join(RENDERER, file), 'utf8'), /<Table[\s>]/, `${file} is exempt but draws no table: drop the exemption`)
  }
})
