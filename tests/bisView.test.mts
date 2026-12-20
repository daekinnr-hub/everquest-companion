// The Best in slot tab's logic without a window (src/renderer/src/features/gear/bisPrefs.ts, bisText.ts)
// and the Gear tab's BEST column reading the board (gearFilter.sortValue). The scoring itself is
// tests/tierWeights.test.mts; the sheet tests/bisSheet.test.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import { BOARD_STATS, CHIP_KEYS, boardToText, laneOf, uniformBoard, type TierChip } from '../src/shared/planner/tierChips'
import { sourceText } from '../src/shared/planner/sourceText'
import { defaultBoard } from '../src/shared/planner/tierDefaults'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import { CAPPED_ATTRIBUTES, defaultBisPrefs, LEGENDS_STAT_CAP, activeSetup, tankResistTargets, withCaps, clampLevel, typedLevel, typedNumber, clampSpellHaste, sanitizeBisPrefs, matchesSaved, sanitizeSaved, withCleared, withLoadedBoard, withPasted, withSavedBoard, withSplit } from '../src/renderer/src/features/gear/bisPrefs'
import { budgetText, chipHint, chipValueText, compareHints, compareRows, hasteNote, loadoutTotals, ownedCopies, termText, totalsRows } from '../src/renderer/src/features/gear/bisText'
import { levelCapNow } from '../src/shared/eraScope'
import { sortValue } from '../src/renderer/src/features/gear/gearFilter'
import type { GearOwnershipMap } from '../src/renderer/src/features/gear/gearOwnership'

function model(classes: GearRow['classes'] = []): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv) }
}

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['HEAD'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

test('stored prefs: anything odd reads as its default; a board must name every chip', () => {
  assert.deepEqual(sanitizeBisPrefs(null), defaultBisPrefs())
  assert.deepEqual(sanitizeBisPrefs('nonsense'), defaultBisPrefs())
  const p = sanitizeBisPrefs({ preset: 'ranged', step: 25, split: true, level: 99, caps: { DEX: 510, RATIO_1H: 3, HP: 'x' }, era: false, owned: true, board: { AC: 'S' } })
  assert.equal(p.preset, 'ranged')
  assert.equal(p.step, 25)
  assert.equal(p.split, true)
  assert.equal(p.level, levelCapNow(), 'clamped to the level cap')
  assert.deepEqual(p.caps, { DEX: 510 }, 'no cap on a ratio, none that is not a number')
  assert.equal(p.board, null, 'a partial board is not a board')
  assert.equal(p.era, false)
  assert.equal(p.owned, true)
  assert.equal(sanitizeBisPrefs({ step: 3 }).step, 4)
  assert.equal(clampLevel(Number.NaN), 55, 'no number reads as the cap')
  assert.equal(defaultBisPrefs().level, 55, 'a new board is at the cap: 55 (Rulers of Kunark)')
  assert.equal(clampLevel(60), 55, 'a stored 60 comes down to 55')
  assert.equal(clampLevel(53), 53)
  assert.equal(sanitizeBisPrefs({ level: 60 }).level, levelCapNow(), 'clamped on load')
})

test('the Level box: emptied to retype, it keeps the stored level instead of putting 1 under the typing (audit 2026-11-27 gear-4)', () => {
  // What the box stores as the player clears 50 and types 4, then 5.
  let level = 50
  for (const text of ['5', '', '4', '45']) level = typedLevel(text) ?? level
  assert.equal(level, 45)
  assert.equal(typedLevel(''), undefined, 'an empty box stores nothing')
  assert.equal(typedLevel('  '), undefined)
  assert.equal(typedLevel('4'), 4)
  assert.equal(typedLevel('99'), 55, 'a number past the cap still comes down to it')
  assert.equal(typedLevel('0'), 1)
})

test('the board in force follows the classes until the player edits it', () => {
  assert.equal(activeSetup(defaultBisPrefs(), ['RNG']).board.DEX, 'S')
  assert.equal(laneOf(activeSetup(defaultBisPrefs(), ['WAR']).board, 'MANA'), 'Off')
  const own = { ...defaultBisPrefs(), board: uniformBoard('C') }
  assert.equal(laneOf(activeSetup(own, ['WAR']).board, 'MANA'), 'C', 'an edited board is the player\'s')
})

test('split resists: the five take the RESISTS lane, joined RESISTS takes the best of the five', () => {
  const board = { ...uniformBoard('F'), RESISTS: 'B' as const }
  const split = withSplit({ ...defaultBisPrefs(), board })
  assert.equal(split.split, true)
  assert.equal(split.board?.SV_FIRE, 'B')
  const joined = withSplit({ ...split, board: { ...uniformBoard('F'), SV_COLD: 'A', SV_FIRE: 'D' } })
  assert.equal(joined.board?.RESISTS, 'A')
  assert.equal(withSplit(defaultBisPrefs()).board, null, 'a default board stays a default')
})

test('a pasted board is laid over the board in force; a foreign line is refused', () => {
  const line = boardToText({ board: defaultBoard('ranged', []), step: 2, split: false, caps: { DEX: 300 } })
  const next = withPasted(defaultBisPrefs(), ['WAR'], line)
  assert.equal(next?.board?.DEX, 'S')
  assert.equal(next?.step, 2)
  assert.deepEqual(next?.caps, { DEX: 300 })
  assert.equal(withPasted(defaultBisPrefs(), [], 'hello'), undefined)
})

test('words: values, reasons with STA/WIS/INT shown inside, hints, budget, source', () => {
  assert.equal(chipValueText('HASTE', 36), '36%')
  assert.equal(chipValueText('RATIO_RANGED', 0.2916), '0.29')
  assert.equal(chipValueText('RESISTS', 3), '+3.0 avg')
  assert.equal(chipValueText('DEX', -2), '-2')
  assert.equal(termText({ stats: { HP: 40, STA: 7 } }, { chip: 'HP', value: 82 }), 'HP +82 (STA 7)')
  assert.equal(termText({ stats: { WIS: 8, INT: 3 } }, { chip: 'MANA', value: 124 }), 'Mana +124 (WIS 8, INT 3)')
  assert.equal(termText({ stats: { DEX: 9 } }, { chip: 'DEX', value: 9 }), 'DEX +9')
  assert.match(chipHint('MANA', conversionsFor(['WAR'], 60), 60) ?? '', /No picked class/)
  assert.match(chipHint('HP', conversionsFor(['WAR'], 60), 60) ?? '', /1 STA is 6\.0 HP/)
  assert.match(chipHint('STR', conversionsFor([], 60), 60) ?? '', /nothing for a bow/)
  assert.deepEqual(budgetText({ ratio: 1.4, band: 'lvl 51+', slot: 'HEAD' }), { text: 'Stat budget estimate: 140% of a typical lvl 51+ head (our own estimate; it does not change the ranking)', tone: 'good' })
  assert.equal(budgetText({ ratio: 0.5, band: 'Legends revamp', slot: 'FEET' })?.tone, 'warn')
  assert.equal(budgetText(undefined), undefined)
  assert.equal(sourceText({ dropZones: ['', 'Lower Guk'], dropMobs: ['', 'the froglok king'], dropLevels: ['', '47'] }), 'Lower Guk · the froglok king (lvl 47)')
  assert.equal(sourceText({ playerCrafted: true }), 'Player crafted')
  assert.equal(sourceText({}), 'Source not stated')
})

test('owned copies count every wearable copy the dump names', () => {
  const map: GearOwnershipMap = new Map([
    ['ring', { facts: [{ place: 'bank' as never, count: 2 }, { place: 'equipped' as never, count: 1 }], exaltations: 0, owned: true, looted: false, lootedNotInDump: false }],
    ['gem', { facts: [], exaltations: 1, owned: false, looted: false, lootedNotInDump: false }]
  ])
  assert.deepEqual([...ownedCopies(map)], [['ring', 3]])
  assert.equal(ownedCopies(null).size, 0)
})

test('totals: summed, haste the best one, the best lane first, a reached cap marked', () => {
  const m = model(['WAR'])
  const rows = [{ stats: { DEX: 5, HASTE: 21 } }, { stats: { DEX: 7, HASTE: 36, AC: 10 } }]
  const totals = loadoutTotals(rows, m, { board: uniformBoard('C'), split: false })
  assert.deepEqual(totals, { DEX: 12, HASTE: 36, AC: 10 })
  const setup = { board: { ...uniformBoard('Off'), DEX: 'S' as const, AC: 'C' as const, HASTE: 'A' as const }, step: 4 as const, split: false, caps: { DEX: 12 } }
  const out = totalsRows(totals, { DEX: 3 }, setup)
  assert.deepEqual(out.map((r) => r.chip), ['DEX', 'HASTE', 'AC'])
  assert.equal(out[0].cap, '12 capped')
  assert.equal(out[0].worn, '3')
  assert.equal(out[2].worn, '-')
  assert.equal(loadoutTotals(rows, m, { board: uniformBoard('C'), split: false }, 25).HASTE, 25, 'item haste down to the room left under the cap')
})

test('spell haste: 0 by default, stored whole between 0 and 100 (owner, 2026-11-25)', () => {
  assert.equal(defaultBisPrefs().spellHaste, 0)
  assert.equal(sanitizeBisPrefs({ spellHaste: 30.4 }).spellHaste, 30)
  assert.equal(sanitizeBisPrefs({ spellHaste: -5 }).spellHaste, 0)
  assert.equal(sanitizeBisPrefs({ spellHaste: 140 }).spellHaste, 100)
  assert.equal(sanitizeBisPrefs({ spellHaste: 'x' }).spellHaste, 0)
  const back = sanitizeBisPrefs(JSON.parse(JSON.stringify({ ...defaultBisPrefs(), spellHaste: 45 })))
  assert.equal(back.spellHaste, 45, 'round-trips through the store')
})

test('the Gear tab BEST column reads the board when one is handed in, and the Ignore haste chip still drops haste', () => {
  const m = model()
  const setup = { board: { ...uniformBoard('Off'), DEX: 'S' as const, HASTE: 'C' as const }, step: 4 as const, split: false, caps: {} }
  const dexHelm = row('Dex Helm', { stats: { DEX: 9, AC: 5 } })
  assert.equal(sortValue(dexHelm, 'BIS', { tier: { model: m, setup } }), 64 * 9)
  const hasteHelm = row('Haste Helm', { stats: { HASTE: 20 } })
  assert.equal(sortValue(hasteHelm, 'BIS', { tier: { model: m, setup } }), 20)
  assert.equal(sortValue(hasteHelm, 'BIS', { tier: { model: m, setup }, ignoreHaste: true }), undefined, 'nothing left: blank, sorts last')
  assert.ok(sortValue(dexHelm, 'BIS', {}) !== undefined, 'without a board the old score still answers (the pure callers)')
})

test('Clear tiers drops every stat to Unassigned and clears the caps (owner R1)', () => {
  const cleared = withCleared({ ...defaultBisPrefs(), caps: { DEX: 300 } })
  assert.ok(CHIP_KEYS.every((c) => cleared.board?.[c] === 'Off'))
  assert.deepEqual(cleared.caps, {})
})

test('named tier lists: saved resolved, same name replaced, sorted, sanitized, loaded (owner R1)', () => {
  const ranged = { board: defaultBoard('ranged', []), step: 2 as const, split: true, caps: { DEX: 300 } }
  let list = withSavedBoard([], '  Malkil ranger ', ranged)
  assert.equal(list[0].name, 'Malkil ranger')
  list = withSavedBoard(list, 'Alt tank', { board: defaultBoard('tank', []), step: 4, split: false, caps: {} })
  list = withSavedBoard(list, 'MALKIL RANGER', { ...ranged, step: 25 })
  assert.deepEqual(list.map((s) => s.name), ['Alt tank', 'MALKIL RANGER'], 'same name in any case replaces')
  assert.equal(withSavedBoard(list, '   ', ranged).length, 2, 'a blank name saves nothing')
  const back = sanitizeSaved(JSON.parse(JSON.stringify(list)))
  assert.deepEqual(back, list)
  assert.deepEqual(sanitizeSaved([{ name: 'x', board: { AC: 'S' } }, 'junk', { board: list[0].board }]), [], 'partial boards and nameless entries are dropped')
  const loaded = withLoadedBoard(defaultBisPrefs(), list[1])
  assert.equal(loaded.step, 25)
  assert.equal(loaded.split, true)
  assert.equal(loaded.board?.DEX, 'S')
  assert.deepEqual(loaded.caps, { DEX: 300 })
  assert.equal(loaded.list, 'MALKIL RANGER', 'the Start from menu shows the list in force')
  assert.ok(matchesSaved(list[1], activeSetup(loaded, [])), 'untouched: not edited')
  assert.ok(!matchesSaved(list[1], { ...activeSetup(loaded, []), caps: {} }), 'a cap removed: edited')
  assert.equal(sanitizeBisPrefs({ list: 'Alt tank' }).list, 'Alt tank')
  assert.equal(sanitizeBisPrefs({ list: 3 }).list, null)
})

test('the hover compare: board stats either item states, best lane first, ratios only where they swing', () => {
  const setup = { board: { ...uniformBoard('Off'), DEX: 'S' as const, AC: 'C' as const, RATIO_1H: 'A' as const }, step: 4 as const, split: false, caps: {} }
  const rows = compareRows({ DEX: 9, AC: 5, STR: 4, RATIO_1H: 0.4 }, { DEX: 9, AC: 8 }, setup, { ratioShown: () => false })
  assert.deepEqual(rows.map((r) => [r.chip, r.best, r.worn, r.ahead]), [['DEX', '+9', '+9', 'same'], ['AC', '+5', '+8', 'worn']], 'STR is Unassigned, the ratio does not swing here')
  assert.equal(compareRows({ RATIO_1H: 0.4 }, {}, setup, { ratioShown: () => true })[0].worn, '-')
  assert.deepEqual(rows.map((r) => r.diff), ['=', '\u22123'], 'the Diff column (owner, 2026-12-12)')
})

test('the Diff column: signed, at the places each stat is written to, and it adds up beside the rounded values', () => {
  const setup = { board: { ...uniformBoard('S') }, step: 4 as const, split: false, caps: {} }
  const diff = (chip: TierChip, best: number, worn: number): string | undefined => compareRows({ [chip]: best }, { [chip]: worn }, setup, { ratioShown: () => true })[0].diff
  assert.equal(diff('RESISTS', 4.2, 5.4), '\u22121.2')
  assert.equal(diff('HASTE', 0, 50), '\u221250%')
  assert.equal(diff('RATIO_1H', 0.8, 0.55), '+0.25')
  assert.equal(diff('HP', 209.5, 62.4), '+148', '210 and 62 are shown')
  assert.equal(diff('HP', 10.2, 10), '=')
})

test('the hover compare says what is inside HP and Mana, as the cards do (owner 2026-12-12: where did the STA go)', () => {
  const m = model()
  const setup = { board: { ...uniformBoard('Off'), HP: 'A' as const, MANA_INT: 'B' as const, MANA_WIS: 'B' as const, STR: 'C' as const }, step: 4 as const, split: false, caps: {} }
  const hammerhead = row('Hammerhead Helm', { stats: { STR: 17, STA: 17, AC: 26 } })
  const crown = row('Crown of Rile', { stats: { STR: 40, INT: 24, WIS: 24, MANA: 90, HP: 150 } })
  const rows = compareRows(m.valuesOf(crown), m.valuesOf(hammerhead), setup, { ratioShown: () => false, best: crown, worn: hammerhead })
  const hp = rows.find((r) => r.chip === 'HP')
  const mana = rows.find((r) => r.chip === 'MANA')
  assert.match(hp?.worn ?? '', /^\+\d+ \(STA 17\)$/, 'worn HP is STA only, and says so')
  assert.match(mana?.best ?? '', /\(WIS 24, INT 24\)$/)
  assert.equal(mana?.worn, '-')
  assert.equal(rows.find((r) => r.chip === 'STR')?.best, '+40', 'other stats are unchanged')
  const hints = compareHints(rows, m.conv, 55)
  assert.equal(hints.length, 2)
  assert.match(hints[0], /^Includes STA: 1 STA is .* HP for your classes at level 55\.$/)
  assert.deepEqual(compareHints(compareRows({ STR: 4 }, {}, setup, { ratioShown: () => false }), m.conv, 55), [])
})

test('the haste note says why haste counted less: it does not stack', () => {
  assert.equal(hasteNote(36, 36, 21), undefined)
  assert.equal(hasteNote(undefined, 0, 30), undefined)
  assert.match(hasteNote(30, 0, 36) ?? '', /does not count, another slot gives 36%/)
  assert.match(hasteNote(41, 5, 36) ?? '', /only 5% counts/)
})
test("targets are the board's caps: set several, clear one, tanking resists, the stat cap kept (owner)", () => {
  const setup = activeSetup(defaultBisPrefs(), ['WAR'])
  const p = withCaps({ ...defaultBisPrefs(), caps: { DEX: 300 } }, setup, { ...tankResistTargets(false), STR: 510, DEX: undefined, RATIO_1H: 2 })
  assert.deepEqual(p.caps, { RESISTS: 200, STR: 510 }, 'DEX cleared, no target on a ratio')
  assert.notEqual(p.board, null, "the board becomes the player's own, as a single cap does")
  assert.deepEqual(Object.keys(tankResistTargets(true)).sort(), ['SV_COLD', 'SV_DISEASE', 'SV_FIRE', 'SV_MAGIC', 'SV_POISON'])
  assert.ok(!CAPPED_ATTRIBUTES.includes('STA'), 'STA lives inside HP')
  assert.equal(defaultBisPrefs().targets, false, 'off by default')
  assert.equal(sanitizeBisPrefs({ targets: true, statCap: 540.4 }).statCap, 540)
  assert.equal(sanitizeBisPrefs({ statCap: -3 }).statCap, LEGENDS_STAT_CAP)
  const rows = totalsRows({ STR: 400 }, { STR: 520 }, { ...setup, caps: { STR: 510, RESISTS: 200 } })
  const res = rows.find((r) => r.chip === 'RESISTS')
  assert.equal(res?.capValue, 200, 'a target shows even when neither loadout states the stat')
  assert.equal(rows.find((r) => r.chip === 'STR')?.wornReached, true)
  const byDefault = totalsRows({ STR: 600 }, { STR: 200 }, { ...setup, board: { ...setup.board, STR: 'A' } }, { defaults: { STR: 510 } })
  const strRow = byDefault.find((r) => r.chip === 'STR')
  assert.deepEqual([strRow?.cap, strRow?.capValue, strRow?.capDefault], ['510 capped', undefined, 510], 'the default cap shows with no target set')
  const own = totalsRows({ STR: 600 }, {}, { ...setup, board: { ...setup.board, STR: 'A' }, caps: { STR: 700 } }, { defaults: { STR: 510 } })
  assert.equal(own.find((r) => r.chip === 'STR')?.cap, '700', 'a target wins over the default')
})

test('typedNumber: the spell haste and margin boxes commit only a whole value, clamped; an empty or half-typed box commits nothing', () => {
  assert.equal(typedNumber('', clampSpellHaste), undefined)
  assert.equal(typedNumber('  ', clampSpellHaste), undefined)
  assert.equal(typedNumber('-', clampSpellHaste), undefined)
  assert.equal(typedNumber('4', clampSpellHaste), 4)
  assert.equal(typedNumber('45', clampSpellHaste), 45)
  assert.equal(typedNumber('150', clampSpellHaste), 100)
  assert.equal(typedNumber('12.6', clampSpellHaste), 13)
})
