// Always one good haste item on the Best in slot sheet (owner, 2026-12-12, after the sheet took his Belt of the
// Four Winds off for Skinner's Belt and left him no haste: "yes always at least 1 haste item"; pure casters
// apart: "wiz enc nec / i think those are the pure casters right"). src/shared/planner/bisSheet.ts `hasteFloor`,
// held by the exact search (bisSearch.ts), the caps pass (bisCaps.ts) and the targets' search (bisAims.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { eraHides, eraUnconfirmed } from '../src/renderer/src/features/planner/plannerData'
import type { ClassAbbr } from '../src/shared/classCombo'
import { buildBisSheet, wornBySheet, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import type { GearRow } from '../src/shared/planner/gear'
import { scaleGearRow } from '../src/shared/planner/gearScale'
import { attributeCaps } from '../src/shared/planner/statCaps'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { buildTierModel, conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'

function row(name: string, slot: GearRow['slots'][number], stats: GearRow['stats']): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: [slot], classes: [], races: ['ALL'], flags: ['Lore Item'], quest: false, playerCrafted: false, stats, effects: [] }
}

const setup = (lanes: Partial<Record<TierChip, Tier>>): TierSetup => ({ board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {} })

function model(classes: readonly ClassAbbr[]): TierModel {
  const conv = conversionsFor(classes, 55)
  return { conv, melee: { level: 55, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 55) }
}

// One belt slot and one cloak slot, each with a STR piece that outscores its haste piece; the Any cells take neither.
const ROWS = [row('Four Winds', 'WAIST', { HASTE: 50 }), row('Skinner', 'WAIST', { STR: 31 }), row('Slow Cloak', 'BACK', { HASTE: 30, STR: 30 }), row('Str Cloak', 'BACK', { STR: 40 }), ...['A', 'B'].map((n) => row(`Orb ${n}`, 'AMMO', { STR: 60 }))]

function sheet(classes: readonly ClassAbbr[], haste: Tier, extra: Partial<BisOptions> = {}): BisSheet {
  return buildBisSheet({ rows: ROWS, setup: setup({ STR: 'S', HASTE: haste }), model: model(classes), classes, hasteRoom: 85, ...extra })
}
const has = (s: BisSheet, name: string): boolean => wornBySheet(s).some((r) => r.name === name)

test('with Haste in a tier a melee keeps the haste item, in the cheapest slot, and its card says so', () => {
  for (const tier of ['A', 'B', 'F'] as const) {
    const s = sheet(['WAR', 'MNK', 'SHM'], tier)
    const at = (cell: string): string | undefined => s.cells.find((c) => c.cell === cell)?.pick?.row.name
    assert.deepEqual([at('WAIST'), at('BACK')], ['Four Winds', 'Str Cloak'], tier)
    assert.ok(!has(s, 'Slow Cloak'), 'its 30% is under three quarters of 50')
    assert.equal(s.cells.find((c) => c.cell === 'WAIST')?.keptForHaste, 50)
  }
})

test('the kept item gives at least three quarters of the best haste that can count: a slow one does not do', () => {
  const s = sheet(['WAR'], 'F', { rows: ROWS.filter((r) => r.name !== 'Four Winds') })
  assert.ok(has(s, 'Slow Cloak'), 'with the belt gone the 30% cloak is the best there is')
  assert.ok(!has(sheet(['WAR'], 'F', { hasteRoom: 0 }), 'Four Winds'), 'no room under the haste cap: no item haste counts, none is kept')
})

test('Haste Unassigned, pure casters only, or no class picked: nothing is kept for its haste', () => {
  assert.ok(!has(sheet(['WAR', 'MNK', 'SHM'], 'Off'), 'Four Winds'))
  assert.ok(!has(sheet(['WIZ', 'ENC', 'NEC'], 'B'), 'Four Winds'))
  assert.ok(!has(sheet([], 'B'), 'Four Winds'))
  assert.ok(has(sheet(['WIZ', 'ENC', 'CLR'], 'B'), 'Four Winds'), 'a cleric may melee')
  assert.ok(has(sheet(['WAR', 'WIZ', 'CLR'], 'B'), 'Four Winds'))
})

test('aiming for targets keeps it too', () => {
  const s = sheet(['WAR'], 'B', { aims: { targets: { STR: 500 } } })
  assert.ok(has(s, 'Four Winds'))
})

test("his sheet (WAR/MNK/SHM, level 55, +11, his board, Haste in A or B, holding the Belt of the Four Winds): a haste item is worn; Haste Unassigned: none is", () => {
  const corpus = buildGearIndex(itemsJson as unknown as ItemDbFile).rows
  const classes: ClassAbbr[] = ['WAR', 'MNK', 'SHM']
  const rows = corpus.map((r) => scaleGearRow(r, { full: 11, fraction: 0 }))
  const m = buildTierModel(corpus, classes, 55, { admit: (r) => !eraHides(r as never, true) })
  const his = (haste: Tier): TierSetup => setup({ AC: 'S', HP: 'S', RESISTS: 'S', STR: 'S', RATIO_1H: 'S', DEX: 'A', HASTE: haste, ATTACK: 'B', MANA_REGEN: 'B', AGI: 'C', MANA_INT: 'D', MANA_WIS: 'D', END: 'B', END_REGEN: 'B' })
  const held = new Map([['belt of the four winds', 1], ["blood's unity", 1], ['jagged blade of war', 1], ["wu's fist of mastery", 2]])
  const opts = (haste: Tier): BisOptions => ({ rows, setup: his(haste), model: m, classes, admit: (r) => !eraUnconfirmed(r as never, true), held, hasteRoom: 85, statCaps: attributeCaps({ value: 553, over: 0.2 }), outside: { STR: 299, DEX: 293, AGI: 237, STA: 204 } })
  for (const haste of ['A', 'B'] as const) {
    const s = buildBisSheet(opts(haste))
    assert.ok((s.totals.HASTE ?? 0) >= 37, `${haste}: ${String(s.totals.HASTE)}`)
    assert.ok(s.cells.some((c) => c.keptForHaste !== undefined || (c.pick?.row.stats.HASTE ?? 0) > 0))
  }
  assert.equal(buildBisSheet(opts('Off')).totals.HASTE, undefined)
})
