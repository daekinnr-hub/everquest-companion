// "Hit my targets" on the Best in slot tab (owner, 2026-12-12: "wearing these gives you 553 all stats and
// 500 all resists and 800 ac and 1000 extra hp and all that"): the measure (src/shared/planner/aimStats.ts),
// the search (bisAims.ts, through buildBisSheet's `aims`), the stored choice (bisPrefs.ts) and the words
// (bisAimText.ts). The corpus case prints its time.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { eraHides, eraUnconfirmed } from '../src/renderer/src/features/planner/plannerData'
import { aimRows, aimSummary, pastTargetText } from '../src/renderer/src/features/gear/bisAimText'
import { aimsFor, defaultBisPrefs, presetAims, sanitizeBisPrefs, withAims, withSplit } from '../src/renderer/src/features/gear/bisPrefs'
import { termText } from '../src/renderer/src/features/gear/bisText'
import type { ClassAbbr } from '../src/shared/classCombo'
import { aimBeside, aimGear, aimPoints, aimStats, aimSetup, aimTotal, aimsInForce, type AimTargets } from '../src/shared/planner/aimStats'
import { buildBisSheet, isLoreRow, mostPossible, wornBySheet, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import type { GearRow } from '../src/shared/planner/gear'
import { scaleGearRow } from '../src/shared/planner/gearScale'
import { outsideStats } from '../src/shared/planner/statOutside'
import { BOARD_STATS, boardToText, uniformBoard, type AimStat, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { defaultBoard } from '../src/shared/planner/tierDefaults'
import { buildTierModel, conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'

const LORE = ['Lore Item']

function row(name: string, slots: GearRow['slots'], stats: GearRow['stats'], over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots, classes: [], races: ['ALL'], flags: LORE, quest: false, playerCrafted: false, stats, effects: [], ...over }
}

const setup = (lanes: Partial<Record<TierChip, Tier>>, over: Partial<TierSetup> = {}): TierSetup => ({ board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {}, ...over })

function model(classes: readonly ClassAbbr[] = []): TierModel {
  const conv = conversionsFor(classes, 55)
  return { conv, melee: { level: 55, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 55) }
}

function aimed(rows: GearRow[], s: TierSetup, targets: AimTargets, extra: Partial<BisOptions> & { beside?: AimTargets } = {}): BisSheet {
  const { beside, ...opts } = extra
  return buildBisSheet({ rows, setup: s, model: model(opts.classes ?? []), classes: [], ...opts, aims: { targets, beside } })
}

const at = (s: BisSheet, cell: PlanSlotId): string | undefined => s.cells.find((c) => c.cell === cell)?.pick?.row.name
const total = (s: BisSheet, stat: AimStat): number | undefined => s.aim?.find((a) => a.stat === stat)?.total
const names = (s: BisSheet): string[] => wornBySheet(s).map((r) => r.name)

test('what a target can be set on: the folded attributes have their own, the weapons none', () => {
  const joined = aimStats(false)
  for (const stat of ['STA', 'WIS', 'INT', 'HP', 'MANA', 'RESISTS', 'HASTE', 'END_REGEN'] as const) assert.ok(joined.includes(stat), stat)
  assert.ok(!(joined as string[]).some((s) => s.startsWith('RATIO') || s === 'DMG_BONUS' || s === 'SV_FIRE'))
  assert.ok(aimStats(true).includes('SV_FIRE') && !aimStats(true).includes('RESISTS'))
})

test('the measure: nothing is 0, the target is 100 of its lane, more than it is no more, and a shortfall costs more the bigger it is', () => {
  const [aim] = aimsInForce(setup({ AC: 'S' }), { AC: 800 })
  assert.deepEqual([aimPoints(aim, 0), aimPoints(aim, 800), aimPoints(aim, 1200)], [0, 100, 100])
  const gain = (from: number): number => aimPoints(aim, from + 100) - aimPoints(aim, from)
  assert.ok(gain(0) > gain(300) && gain(300) > gain(600))
  assert.equal(aimTotal('END_REGEN', 28, 4), 19, 'worn endurance regen stops at 15, a buff adds to it')
  const two = aimsInForce(setup({ AC: 'A', HP: 'S' }), { AC: 800, STA: 500 })
  assert.deepEqual(two.map((a) => [a.stat, a.weight]), [['STA', 1], ['AC', 0.25]], "STA takes HP's lane")
})

// Six slots and the two Any cells; per slot a STR piece, an AC piece and one with some of both.
const SLOTS = ['HEAD', 'ARMS', 'LEGS', 'FEET', 'WAIST', 'CHEST'] as const
const MIXED = SLOTS.flatMap((s) => [row(`${s} str`, [s], { STR: 40 }), row(`${s} ac`, [s], { AC: 60 }), row(`${s} both`, [s], { STR: 22, AC: 35 })])

test('a set that can be reached is reached, and every reached target is said so', () => {
  // Eight cells: 200 STR and 180 AC leave no cell to spare for the wrong piece.
  const s = aimed(MIXED, setup({ STR: 'S', AC: 'S' }), { STR: 200, AC: 180 })
  assert.deepEqual(s.aim?.map((a) => [a.stat, a.reached]), [['AC', true], ['STR', true]], JSON.stringify(s.aim))
  const byTier = buildBisSheet({ rows: MIXED, setup: setup({ STR: 'S', AC: 'S' }), model: model(), classes: [] })
  assert.ok((byTier.totals.STR ?? 0) < 200, 'the tier sheet alone does not reach it')
  assert.equal(byTier.aim, undefined)
})

test('what cannot be reached is reported short by what is missing, and the most possible says why', () => {
  const s = aimed(MIXED, setup({ STR: 'S' }), { STR: 500 })
  // Six STR pieces on their slots, the Any cells the best of the rest: 6 x 40 + 2 x 22.
  assert.equal(total(s, 'STR'), 284)
  assert.equal(s.aim?.[0].reached, false)
  const most = mostPossible({ rows: MIXED, setup: setup({ STR: 'S' }), model: model(), classes: [], aims: { targets: {}, beside: { STR: 100 } } }, ['STR', 'AC'])
  assert.deepEqual(most, { STR: 384, AC: 430 }, 'what stands beside the gear is in it')
})

test('race, AAs and buffs count towards a target, so gear buys only the rest', () => {
  const s = aimed(MIXED, setup({ STR: 'S', AC: 'C' }), { STR: 300, AC: 300 }, { beside: { STR: 260 } })
  assert.deepEqual(s.aim?.map((a) => a.reached), [true, true], JSON.stringify(s.aim))
})

test('a stat in a higher lane wins the trade when both do not fit', () => {
  const targets = { STR: 300, AC: 440 }
  const strFirst = aimed(MIXED, setup({ STR: 'S', AC: 'B' }), targets)
  const acFirst = aimed(MIXED, setup({ STR: 'B', AC: 'S' }), targets)
  assert.ok((total(strFirst, 'STR') ?? 0) > (total(acFirst, 'STR') ?? 0))
  assert.ok((total(acFirst, 'AC') ?? 0) > (total(strFirst, 'AC') ?? 0))
})

test('a target on a stat in Unassigned is not aimed for; with none left the sheet is by tier', () => {
  const s = aimed(MIXED, setup({ AC: 'S' }), { STR: 200, AC: 100 })
  assert.deepEqual(s.aim?.map((a) => a.stat), ['AC'])
  const none = aimed(MIXED, setup({ AC: 'S' }), { STR: 200 })
  assert.equal(none.aim, undefined)
  assert.deepEqual(names(none), names(buildBisSheet({ rows: MIXED, setup: setup({ AC: 'S' }), model: model(), classes: [] })))
})

test('a Lore item is worn once, however much a target wants it; a plain one held as often as held, once if not held', () => {
  const plain = row('Plain Ring', ['FINGER'], { STR: 10 }, { flags: [] })
  const rings = [row('Lore Ring', ['FINGER'], { STR: 50 }), plain]
  const s = aimed(rings, setup({ STR: 'S' }), { STR: 500 }, { held: new Map([['lore ring', 4], ['plain ring', 4]]) })
  assert.equal(names(s).filter((n) => n === 'Lore Ring').length, 1)
  assert.equal(names(s).filter((n) => n === 'Plain Ring').length, 3, 'the other finger and both Any')
  assert.equal(names(aimed(rings, setup({ STR: 'S' }), { STR: 500 })).filter((n) => n === 'Plain Ring').length, 1, 'not held: once (owner, 2026-12-17)')
  const owned = aimed([plain], setup({ STR: 'S' }), { STR: 500 }, { owned: new Map([['plain ring', 1]]) })
  assert.equal(names(owned).length, 1, 'as many as are owned')
})

/** Better than any weapon below in AMMO and both Any cells, so each weapon counts in its hand. */
const filler = [row('Orb', ['AMMO'], { STR: 60 }), row('Orb II', ['AMMO'], { STR: 60 }), row('Orb III', ['AMMO'], { STR: 60 })]

test('a two-hander closes the off hand, and loses to a pair that brings more', () => {
  const axe = row('Great Axe', ['PRIMARY'], { DMG: 40, DELAY: 40, STR: 50 }, { skill: '2H Slashing' })
  const sword = row('Sword', ['PRIMARY'], { DMG: 10, DELAY: 20, STR: 20 }, { skill: '1H Slashing' })
  const shield = (str: number): GearRow => row('Shield', ['SECONDARY'], { STR: str })
  const aim = { STR: 900 }
  const axeWins = aimed([axe, sword, shield(10), ...filler], setup({ STR: 'S' }), aim)
  assert.deepEqual([at(axeWins, 'PRIMARY'), at(axeWins, 'SECONDARY')], ['Great Axe', undefined])
  assert.equal(axeWins.cells.find((c) => c.cell === 'SECONDARY')?.closedByTwoHander, true)
  const pairWins = aimed([axe, sword, shield(40), ...filler], setup({ STR: 'S' }), aim)
  assert.deepEqual([at(pairWins, 'PRIMARY'), at(pairWins, 'SECONDARY')], ['Sword', 'Shield'], 'two cells move together')
})

test('damage first holds: an S ratio keeps the hand from a weapon full of the wanted stat', () => {
  const fast = row('Fast Blade', ['PRIMARY'], { DMG: 20, DELAY: 20 }, { skill: '1H Slashing' })
  const pretty = row('Pretty Blade', ['PRIMARY'], { DMG: 5, DELAY: 30, STR: 40 }, { skill: '1H Slashing' })
  const s = aimed([fast, pretty, ...filler], setup({ STR: 'S', RATIO_1H: 'S' }), { STR: 900 }, { classes: ['WAR'] })
  assert.equal(at(s, 'PRIMARY'), 'Fast Blade')
  assert.ok(s.total <= 100 + 1e-6, 'the ranking weight is not in the points')
  assert.equal(at(aimed([fast, pretty, ...filler], setup({ STR: 'S', RATIO_1H: 'A' }), { STR: 900 }, { classes: ['WAR'] }), 'PRIMARY'), 'Pretty Blade')
})

test('a bow brings its arrow in this mode too', () => {
  const bow = row('Bow', ['RANGE'], { DMG: 20, DELAY: 40, STR: 5 }, { skill: 'Archery' })
  const s = aimed([bow, row('Arrow', ['AMMO'], { DMG: 8 }, { flags: [] }), row('Stone', ['AMMO'], { STR: 9 })], setup({ STR: 'S', RATIO_RANGED: 'S' }), { STR: 100 })
  assert.deepEqual([at(s, 'RANGE'), at(s, 'AMMO')], ['Bow', 'Arrow'])
})

test('haste towards a target is the best single item, held to the haste cap', () => {
  const rows = [row('Belt', ['WAIST'], { HASTE: 40 }), row('Gloves', ['HANDS'], { HASTE: 30, AC: 1 }), row('Plain Gloves', ['HANDS'], { AC: 20 })]
  const s = aimed(rows, setup({ HASTE: 'S', AC: 'S' }), { HASTE: 35, AC: 20 }, { hasteRoom: 36 })
  assert.equal(total(s, 'HASTE'), 36)
  assert.ok(names(s).includes('Plain Gloves'), 'the second haste item brings nothing')
  assert.deepEqual(s.aim?.map((a) => a.reached), [true, true])
})

test("a card's score is what its item adds to the rest, and its reasons are the targets'", () => {
  const s = aimed([row('Helm', ['HEAD'], { STR: 30, STA: 20 }), row('Boots', ['FEET'], { STR: 30 })], setup({ STR: 'S', HP: 'S' }), { STR: 40, STA: 100 })
  const helm = s.cells.find((c) => c.pick?.row.name === 'Helm')?.pick
  const reasons = [...(helm?.reasons ?? [])].sort((a, b) => String(a.stat).localeCompare(String(b.stat)))
  assert.deepEqual(reasons.map((t) => [t.stat, t.value, t.counted]), [['STA', 20, undefined], ['STR', 30, 10]], 'the boots already give 30 of the 40')
  assert.deepEqual(reasons.map((t) => termText(helm?.row as GearRow, t)), ['STA +20', 'STR +30, counts 10'])
  assert.equal(pastTargetText('Helm', helm?.reasons ?? []), 'Helm: your targets still need 10 of its 30 STR.')
})

const corpus = buildGearIndex(itemsJson as unknown as ItemDbFile).rows
const TRIO: ClassAbbr[] = ['WAR', 'MNK', 'SHM']

test('over the corpus, a level 55 WAR/MNK/SHM at +11: closer than the tier sheet on every set, no Lore item twice, the same answer twice, and quick', () => {
  const rows = corpus.map((r) => scaleGearRow(r, { full: 11, fraction: 0 }))
  const m = buildTierModel(corpus, TRIO, 55, { admit: (r) => !eraHides(r as never, true) })
  const beside = { STR: 299, DEX: 293, AGI: 237, STA: 204, WIS: 109, INT: 89, CHA: 74, RESISTS: 46 }
  const board = defaultBoard('classes', TRIO)
  const base: BisOptions = { rows, setup: { board, step: 4, split: false, caps: {} }, model: m, classes: TRIO, admit: (r) => !eraUnconfirmed(r as never, true), hasteRoom: 85 }
  const tier = buildBisSheet(base)
  const aims = (targets: AimTargets) => aimsInForce(aimSetup(base.setup, m.conv), targets, beside)
  const worth = (s: BisSheet, targets: AimTargets): number => aims(targets).reduce((sum, a) => sum + aimPoints(a, aimGear(wornBySheet(s), a.stat, m, 85)), 0)
  for (const preset of ['everything', 'melee', 'tank'] as const) {
    const targets = presetAims(preset, { cap: 553, split: false })
    const t0 = performance.now()
    const s = buildBisSheet({ ...base, aims: { targets, beside } })
    const ms = performance.now() - t0
    console.log(`targets ${preset}: ${ms.toFixed(0)} ms, ${s.aim?.map((a) => `${a.stat} ${String(Math.round(a.total))}/${String(a.target)}`).join(', ') ?? ''}`)
    assert.ok(worth(s, targets) > worth(tier, targets), preset)
    assert.ok(Math.abs(worth(s, targets) - s.total) < 0.01, 'the total is the measure')
    const lore = wornBySheet(s).flatMap((r) => (isLoreRow(r) ? [r.key] : []))
    assert.equal(new Set(lore).size, lore.length)
    assert.deepEqual(names(buildBisSheet({ ...base, aims: { targets, beside } })), names(s))
    assert.ok(ms < 4000, `${ms.toFixed(0)} ms`)
  }
})

test('stored: the mode and the targets round-trip, an older store reads as by tier, and the board is never touched', () => {
  const old = sanitizeBisPrefs({ caps: { STR: 400 }, targets: true })
  assert.deepEqual([old.mode, old.aims], ['tier', {}])
  const set = withAims({ ...old, mode: 'aims' }, { STA: 553, AC: 800 })
  assert.deepEqual(sanitizeBisPrefs(JSON.parse(JSON.stringify(set))), set)
  assert.deepEqual([set.caps, set.board, set.targets], [old.caps, old.board, old.targets], 'caps, board and the Target column as they were')
  assert.deepEqual(withAims(set, { AC: undefined }).aims, { STA: 553 }, 'an emptied box clears one')
  assert.deepEqual(sanitizeBisPrefs({ mode: 'x', aims: { STA: 'a', RATIO_1H: 2, WIS: 100 } }).aims, { WIS: 100 })
  const line = (p: typeof set): string => boardToText({ board: defaultBoard('classes', TRIO), step: p.step, split: p.split, caps: p.caps })
  assert.equal(line(set), line(old), 'Copy board says nothing of the targets')
})

test('the sets: his numbers, and resists follow the split', () => {
  const all = presetAims('everything', { cap: 553, split: false })
  assert.deepEqual(all, { STR: 553, STA: 553, AGI: 553, DEX: 553, WIS: 553, INT: 553, CHA: 553, RESISTS: 500, AC: 800, HP: 1000 })
  assert.deepEqual(presetAims('tank', { cap: 510, split: false }), { STA: 510, AGI: 510, RESISTS: 200, AC: 800, HP: 1000 })
  assert.equal(presetAims('melee', { cap: 510, split: false }).RESISTS, undefined)
  const five = { SV_FIRE: 500, SV_COLD: 500, SV_MAGIC: 500, SV_DISEASE: 500, SV_POISON: 500 }
  assert.deepEqual(aimsFor({ RESISTS: 500, AC: 1 }, true), { AC: 1, ...five })
  assert.deepEqual(aimsFor({ AC: 1, ...five, SV_FIRE: 250 }, false), { AC: 1, RESISTS: 450 })
  const split = withSplit({ ...defaultBisPrefs(), aims: { RESISTS: 500 } })
  assert.deepEqual(withAims(split, { SV_FIRE: undefined }).aims, { SV_COLD: 500, SV_MAGIC: 500, SV_DISEASE: 500, SV_POISON: 500 })
})

test('joining resists averages the ones set, and a target set while joined leaves the split ones stored', () => {
  assert.deepEqual(aimsFor({ SV_FIRE: 300 }, false), { RESISTS: 300 }, 'one of five set: its own number, not a fifth of it')
  assert.deepEqual(aimsFor({ SV_FIRE: 300, SV_COLD: 100 }, false), { RESISTS: 200 })
  const five = { SV_FIRE: 300, SV_COLD: 100, SV_MAGIC: 100, SV_DISEASE: 100, SV_POISON: 100 }
  let p = { ...defaultBisPrefs(), split: true, mode: 'aims' as const, aims: five }
  p = withSplit(p)
  p = withAims(p, { AC: 800 })
  assert.deepEqual(p.aims, { ...five, AC: 800 }, 'stored as typed: the joined average is a reading, not a write')
  assert.deepEqual(aimsFor(withSplit(p).aims, true), { ...five, AC: 800 }, 'split again: the five as they were')
  // A joined Resists target typed over them replaces the five; a split one typed over a joined target keeps the other four.
  assert.deepEqual(withAims(p, { RESISTS: 250 }).aims, { AC: 800, RESISTS: 250 })
  const joined = { ...defaultBisPrefs(), mode: 'aims' as const, aims: { RESISTS: 250 } }
  assert.deepEqual(withAims({ ...joined, split: true }, { SV_FIRE: 400 }).aims, { SV_FIRE: 400, SV_COLD: 250, SV_MAGIC: 250, SV_DISEASE: 250, SV_POISON: 250 })
})

test('the line above the cards: reached, short by how much, the most possible, and what is not aimed for', () => {
  const board = setup({ STR: 'S', AGI: 'A', AC: 'S' })
  const targets = { STR: 553, AGI: 553, AC: 800, CHA: 553 }
  const read = (stat: AimStat, t: number, target: number) => ({ stat, target, gear: t, total: t, reached: t >= target })
  const readings = [read('STR', 600, 553), read('AC', 800, 800), read('AGI', 534.6, 553)]
  assert.equal(aimSummary(readings, board, targets, { AGI: 492.4 }), 'Reaches 2 of 3 targets. Short: AGI 19 (most possible 492). Not aimed for, Unassigned on your board: CHA.')
  assert.equal(aimSummary(readings, board, { STR: 553 }, { AGI: 700 }), 'Reaches 2 of 3 targets. Short: AGI 19.', 'it could be had alone: no ceiling')
  assert.equal(aimSummary(readings.slice(0, 2), board, { STR: 553 }), 'Reaches all 2 targets.')
  assert.match(aimSummary(undefined, board, {}), /^No targets yet, so this is best by tier/)
  assert.match(aimSummary(undefined, board, { CHA: 553 }), /Not aimed for, Unassigned on your board: CHA\.$/)
})

test('the totals rows: STA on its own, the whole character held to the target, HP as the items state it', () => {
  const m = model(['WAR'])
  const sta = { key: 'STA' as const, amount: 40, percent: false, from: ['Stamina'] }
  const hp = { key: 'HP' as const, amount: 100, percent: false, from: ['Talisman'] }
  const outside = outsideStats({ race: 'Iksar', classes: ['WAR'], eminence: 0 }, [{ points: [sta, hp], percents: [], rows: [] }])
  const beside = aimBeside(outside, m)
  assert.equal(beside.STA, 70 + 15 + 40)
  assert.equal(beside.HP, 100, "the buff's STA is STA's, not HP's")
  const best = [row('A', ['HEAD'], { STA: 75, HP: 900, END_REGEN: 20 })]
  const rows = aimRows(best, [row('B', ['HEAD'], { STA: 30 })], { setup: setup({ HP: 'S', END_REGEN: 'C' }), targets: { STA: 200, HP: 1200, CHA: 300, END_REGEN: 15 }, beside, outside, model: m, most: { HP: 1100 } })
  const of = (chip: string): unknown[] => {
    const r = rows.find((x) => x.chip === chip)
    return [r?.label, r?.worn, r?.best, r?.outside, r?.withBuffs, r?.capValue, r?.aim?.note, r?.aim?.most]
  }
  assert.deepEqual(of('STA'), ['STA', '30', '75', '+125', '200', 200, 'reached', undefined])
  assert.deepEqual(of('HP'), ['HP (without STA)', '0', '900', '+100', '1000', 1200, '200 short', 'most possible: 1100'])
  assert.deepEqual(of('CHA').slice(5), [300, 'not aimed for', undefined], 'Unassigned: shown, said, not aimed for')
  assert.equal(rows.at(-1)?.chip, 'CHA', 'and last')
  assert.deepEqual(of('END_REGEN').slice(2, 7), ['20', undefined, '15', 15, 'reached'])
  assert.match(String(rows.find((r) => r.chip === 'END_REGEN')?.withBuffsWhy), /up to 15/)
  assert.equal(rows.find((r) => r.chip === 'HP')?.outsideWhy, 'Buffs: Talisman.')
})
