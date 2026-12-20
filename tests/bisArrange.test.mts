// The player's own arrangement of the Best in slot sheet (src/shared/planner/bisArrange.ts, bisSheet.ts
// `readBisSheet`; owner, 2026-12-13: "items that are recommended for either Any slot can be swapped with the
// recommendations for the other Any slot or for the slot(s) that the item would normally be equipped").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'
import { planBisSheet, readBisSheet, type BisOptions, type BisPlan, type BisSheet } from '../src/shared/planner/bisSheet'
import { arrangementApplies, canSwap, placementOf, sanitizeArrangement, swapTargets, withSwap, type BisArrangement } from '../src/shared/planner/bisArrange'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'
import { defaultBisPrefs, sanitizeBisPrefs } from '../src/renderer/src/features/gear/bisPrefs'

const LORE = { flags: ['Lore Item'] }

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['CHEST'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

function setup(lanes: Partial<Record<TierChip, Tier>>, over: Partial<TierSetup> = {}): TierSetup {
  return { board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {}, ...over }
}

/** Units of 1, so points read as lane weight x value (S 64, C 1). */
function flatModel(classes: readonly ClassAbbr[] = []): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, melee: { level: 60, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

function plan(rows: GearRow[], s: TierSetup, extra: Partial<BisOptions> = {}): BisPlan {
  const classes = extra.classes ?? []
  return planBisSheet({ rows, setup: s, model: flatModel(classes), classes, ...extra })
}

const pickOf = (sheet: BisSheet, cell: PlanSlotId): string | undefined => sheet.cells.find((c) => c.cell === cell)?.pick?.row.name
const cellOf = (sheet: BisSheet, cell: PlanSlotId): BisSheet['cells'][number] | undefined => sheet.cells.find((c) => c.cell === cell)
const picks = (sheet: BisSheet, cells: readonly PlanSlotId[]): (string | undefined)[] => cells.map((c) => pickOf(sheet, c))

/** The owner's example: three chest pieces, one in Chest and one in each Any slot. */
const AZURE = row('Robe of the Azure Sky', { ...LORE, stats: { AC: 30, HP: 10 } })
const RUSSET = row('Lustrous Russet Breastplate', { ...LORE, stats: { AC: 25, HASTE: 20 } })
const TOLAN = row("Tolan's Darkwood Breastplate", { ...LORE, stats: { AC: 20, STR: 12 } })
const EARRING = row('Bashing Earring', { ...LORE, slots: ['EAR'], stats: { AC: 5 } })
const CHESTS = [AZURE, RUSSET, TOLAN, EARRING]
const CHEST_CELLS: PlanSlotId[] = ['CHEST', 'ANY1', 'ANY2']

/** The sheet after the player swaps `cells` on what is `shown` (the sheet's own layout `chosen`, the arrangement in force `current`). */
function swap(p: BisPlan, { chosen, shown, current }: { chosen: BisSheet; shown: BisSheet; current: BisArrangement | null }, cells: [PlanSlotId, PlanSlotId]): { sheet: BisSheet; arrangement: BisArrangement | null } {
  assert.ok(canSwap(shown, cells[0], cells[1]), `${cells.join(' and ')} can swap`)
  const arrangement = withSwap(current, chosen, shown, cells)
  if (!arrangementApplies(arrangement, chosen)) return { sheet: chosen, arrangement }
  return { sheet: readBisSheet(p, placementOf(arrangement, chosen)), arrangement }
}

test('the three chest pieces rearrange between Chest and both Any slots in any order, the total unchanged (owner, 2026-12-13)', () => {
  const p = plan(CHESTS, setup({ AC: 'C', HP: 'C', STR: 'C', HASTE: 'B' }), { hasteRoom: 40 })
  const chosen = readBisSheet(p)
  assert.ok(picks(chosen, ['EAR', 'EAR2']).includes('Bashing Earring'))
  assert.deepEqual(new Set(picks(chosen, CHEST_CELLS)), new Set([AZURE.name, RUSSET.name, TOLAN.name]), 'the three pieces fill Chest and the Any slots')
  assert.deepEqual(swapTargets(chosen, 'CHEST'), ['ANY1', 'ANY2'], 'Chest trades only with the Any slots: not the ear')
  // Every order of the three, reached by swaps, scores the board's total.
  const seen = new Set<string>()
  let shown = chosen
  let arrangement: BisArrangement | null = null
  for (const cells of [['CHEST', 'ANY1'], ['ANY1', 'ANY2'], ['CHEST', 'ANY1'], ['ANY1', 'ANY2'], ['CHEST', 'ANY1'], ['ANY1', 'ANY2']] as [PlanSlotId, PlanSlotId][]) {
    ;({ sheet: shown, arrangement } = swap(p, { chosen, shown, current: arrangement }, cells))
    seen.add(picks(shown, CHEST_CELLS).join('|'))
    assert.equal(shown.total, chosen.total, `${cells.join(' <-> ')}: the same items, the same total`)
    assert.deepEqual(shown.totals, chosen.totals, 'and the same totals table (haste once)')
    assert.equal(shown.filled, chosen.filled)
    assert.deepEqual(shown.cells.map((c) => c.cell), chosen.cells.map((c) => c.cell), 'cells keep their order')
  }
  assert.equal(seen.size, 6, 'all six orders of the three pieces')
  assert.equal(arrangement, null, 'six swaps around the cycle bring it back: no arrangement left')
})

test('a swapped card reads the same score in its new cell, haste counted above the other cells, and the next best are its new cell\'s', () => {
  const plain = row('Plain Tunic', { stats: { AC: 3 } })
  const p = plan([...CHESTS, plain], setup({ AC: 'C', HP: 'C', STR: 'C', HASTE: 'B' }), { hasteRoom: 40 })
  const chosen = readBisSheet(p)
  const where = CHEST_CELLS.find((c) => pickOf(chosen, c) === RUSSET.name) ?? 'CHEST'
  const other: PlanSlotId = where === 'CHEST' ? 'ANY1' : 'CHEST'
  const { sheet } = swap(p, { chosen, shown: chosen, current: null }, [where, other])
  const before = cellOf(chosen, where)?.pick
  const after = cellOf(sheet, other)?.pick
  assert.equal(after?.row.name, RUSSET.name)
  assert.deepEqual([after?.score, after?.hasteCounted], [before?.score, before?.hasteCounted], 'the haste piece scores the same in its new cell')
  assert.equal(cellOf(sheet, 'CHEST')?.runnersUp.every((r) => r.row.slots.includes('CHEST')), true, "Chest's next best are chest pieces")
  assert.ok(!cellOf(sheet, 'CHEST')?.runnersUp.some((r) => r.row.name === pickOf(sheet, 'CHEST')), 'never the item already in the cell')
  assert.equal(sheet.arranged?.delta, 0)
})

test('a swap is refused where an item does not fit: a chest piece never goes in an ear', () => {
  const p = plan(CHESTS, setup({ AC: 'C' }))
  const chosen = readBisSheet(p)
  assert.equal(canSwap(chosen, 'ANY1', 'EAR'), false)
  assert.equal(canSwap(chosen, 'EAR', 'CHEST'), false)
  assert.equal(canSwap(chosen, 'CHEST', 'CHEST'), false, 'not with itself')
  // A placement that tries it anyway is not a rearrangement: the sheet reads as chosen.
  const wrong = readBisSheet(p, { EAR: AZURE.key, CHEST: EARRING.key })
  assert.equal(wrong.arranged, undefined)
  assert.deepEqual(picks(wrong, ['EAR', 'CHEST']), picks(chosen, ['EAR', 'CHEST']))
  assert.equal(readBisSheet(p, { CHEST: 'not an item it chose' }).arranged, undefined, 'nor an item the sheet did not choose')
})

test('Ammo never trades: no stat item goes in, no arrow comes out (owner, 2026-12-13: Ammo gives no stats)', () => {
  const bow = row('Plain Bow', { ...LORE, slots: ['RANGE'], skill: 'Archery', stats: { DMG: 10, DELAY: 30, AC: 2 } })
  const arrow = row('Shardwing Arrow', { slots: ['AMMO'], skill: 'Archery', stats: { DMG: 12, AC: 1 } })
  const p = plan([...CHESTS, bow, arrow], setup({ RATIO_RANGED: 'S', AC: 'C' }), { classes: ['RNG'] })
  const chosen = readBisSheet(p)
  assert.equal(pickOf(chosen, 'AMMO'), 'Shardwing Arrow')
  for (const c of chosen.cells) assert.equal(canSwap(chosen, 'AMMO', c.cell), false, `Ammo and ${c.cell}`)
  assert.ok(!swapTargets(chosen, 'ANY1').includes('AMMO'))
  assert.equal(readBisSheet(p, { AMMO: AZURE.key, CHEST: arrow.key }).arranged, undefined)
})

test('a weapon moved between a hand and an Any slot changes the total by its ratio, and the sheet says so', () => {
  const fast = row('Fast Sword', { ...LORE, slots: ['PRIMARY'], skill: '1H Slashing', stats: { DMG: 20, DELAY: 10, STR: 1 } })
  const strong = row('Strong Sword', { ...LORE, slots: ['PRIMARY'], skill: '1H Slashing', stats: { DMG: 10, DELAY: 20, STR: 30 } })
  const p = plan([fast, strong], setup({ RATIO_1H: 'A', STR: 'C' }))
  const chosen = readBisSheet(p)
  assert.equal(pickOf(chosen, 'PRIMARY'), 'Fast Sword')
  const any: PlanSlotId = pickOf(chosen, 'ANY1') === 'Strong Sword' ? 'ANY1' : 'ANY2'
  assert.ok(canSwap(chosen, 'PRIMARY', any), 'a one-hander for a one-hander: allowed')
  const { sheet } = swap(p, { chosen, shown: chosen, current: null }, ['PRIMARY', any])
  assert.equal(pickOf(sheet, 'PRIMARY'), 'Strong Sword')
  const sum = (s: BisSheet): number => s.cells.reduce((t, c) => t + (c.pick?.score ?? 0), 0)
  assert.ok(Math.abs(sheet.total - sum(sheet)) < 1e-6, 'the total is still what the cards add up to')
  assert.ok(sheet.total < chosen.total, 'the faster sword was in the hand for its ratio')
  assert.ok(Math.abs((sheet.arranged?.delta ?? 0) - (sheet.total - chosen.total)) < 1e-6, 'the change is stated')
  assert.deepEqual(sheet.totals, chosen.totals, 'the stats table does not change: ratios are not in it')
})

test('a two-hander stays where it is: it never trades out of Primary for a one-hander, and never goes in Secondary', () => {
  const axe = row('Greataxe', { ...LORE, slots: ['PRIMARY'], skill: '2H Slashing', stats: { DMG: 60, DELAY: 40, STR: 5 } })
  const sword = row('Sword', { ...LORE, slots: ['PRIMARY', 'SECONDARY'], skill: '1H Slashing', stats: { DMG: 10, DELAY: 20, STR: 20 } })
  const p = plan([axe, sword], setup({ RATIO_2H: 'S', STR: 'C' }), { classes: ['WAR'] })
  const chosen = readBisSheet(p)
  assert.equal(pickOf(chosen, 'PRIMARY'), 'Greataxe')
  const any = CHEST_CELLS.find((c) => pickOf(chosen, c) === 'Sword') ?? 'ANY1'
  assert.equal(canSwap(chosen, 'PRIMARY', any), false, 'Secondary would open with nothing chosen for it')
  assert.equal(readBisSheet(p, { PRIMARY: sword.key, [any]: axe.key }).arranged, undefined)
})

test('a swap is kept only while the sheet still chooses those items: a changed recommendation falls back', () => {
  const lanes = setup({ AC: 'C', HP: 'C', STR: 'C' })
  const p = plan(CHESTS, lanes)
  const chosen = readBisSheet(p)
  const { arrangement } = swap(p, { chosen, shown: chosen, current: null }, ['CHEST', 'ANY1'])
  assert.ok(arrangementApplies(arrangement, chosen))
  // A better chest piece comes along: the sheet chooses again, and the old swap no longer names its picks.
  const better = row('Velium Breastplate', { ...LORE, stats: { AC: 60 } })
  const again = readBisSheet(plan([...CHESTS, better], lanes))
  assert.equal(arrangementApplies(arrangement, again), false)
  assert.equal(arrangementApplies(null, again), false)
  // Swapping straight back is no arrangement at all.
  const back = withSwap(arrangement, chosen, readBisSheet(p, placementOf(arrangement as BisArrangement, chosen)), ['CHEST', 'ANY1'])
  assert.equal(back, null)
})

test('a swap is score-neutral with a cap that binds and when the sheet aims for targets', () => {
  const capped = plan(CHESTS, setup({ AC: 'C', STR: 'S' }, { caps: { STR: 5 } }))
  const capChosen = readBisSheet(capped)
  const capSwapped = swap(capped, { chosen: capChosen, shown: capChosen, current: null }, ['ANY1', 'ANY2']).sheet
  assert.equal(capSwapped.total, capChosen.total)
  assert.deepEqual(capSwapped.totals, capChosen.totals)
  const aimed = plan(CHESTS, setup({ AC: 'S', HP: 'C' }), { aims: { targets: { AC: 70 } } })
  const aimChosen = readBisSheet(aimed)
  const aimSwapped = swap(aimed, { chosen: aimChosen, shown: aimChosen, current: null }, ['CHEST', 'ANY2']).sheet
  assert.equal(aimSwapped.total, aimChosen.total)
  assert.deepEqual(aimSwapped.aim, aimChosen.aim)
  assert.equal(aimSwapped.arranged?.delta, 0)
})

test('the arrangement is stored with the Best in slot prefs and read back checked', () => {
  assert.equal(defaultBisPrefs().arrangement, null)
  assert.equal(sanitizeBisPrefs({}).arrangement, null, 'a store written before it reads as none')
  const arrangement = { from: { CHEST: 'a', ANY1: 'b' }, to: { CHEST: 'b', ANY1: 'a' } }
  assert.deepEqual(sanitizeBisPrefs(JSON.parse(JSON.stringify({ ...defaultBisPrefs(), arrangement }))).arrangement, arrangement)
  assert.equal(sanitizeArrangement({ from: { CHEST: 'a' }, to: { CHEST: 'b', ANY1: 'a' } }), null, 'a moved cell without its chosen item')
  assert.equal(sanitizeArrangement({ from: { AMMO: 'a', CHEST: 'b' }, to: { AMMO: 'b', CHEST: 'a' } }), null, 'never Ammo')
  assert.equal(sanitizeArrangement('x'), null)
})
