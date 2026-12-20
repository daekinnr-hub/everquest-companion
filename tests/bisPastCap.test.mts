// The Best in slot sheet past a stat cap (owner, 2026-12-12): race, AAs and the trio's suggested buffs
// fill the cap before gear does (src/shared/planner/statOutside.ts), and an item's points past it count
// the soft cap's fifth, in its score and in what the sheet picks (bisCaps.ts `LoadoutRest`).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ITEM_AC_NOTE, capsLine, loadoutTotals, pastCapText, termText, totalsRows } from '../src/renderer/src/features/gear/bisText'
import { defaultBisPrefs, sanitizeBisPrefs } from '../src/renderer/src/features/gear/bisPrefs'
import { rankAas } from '../src/shared/aaRanks'
import { aaCapView } from '../src/shared/aaSpecial'
import type { ClassAbbr } from '../src/shared/classCombo'
import { buildBisSheet, cellScore, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import type { GearRow } from '../src/shared/planner/gear'
import { attributeCaps, countedAmount } from '../src/shared/planner/statCaps'
import { outsideStats, ownAttributes, roomFor } from '../src/shared/planner/statOutside'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'
import { HALF_ELF_AA, PLANAR_POWER_AA, statCapOf } from '../src/shared/reincarnationCap'
import type { BuffTotals } from '../src/shared/spellLoadout'

const TRIO: ClassAbbr[] = ['WAR', 'MNK', 'SHM']
const SOFT = attributeCaps({ value: 553, over: 0.2 })

function row(name: string, slot: GearRow['slots'][number], stats: GearRow['stats'], flags: string[] = []): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: [slot], classes: [], races: ['ALL'], flags, quest: false, playerCrafted: false, stats, effects: [] }
}

const setup = (lanes: Partial<Record<TierChip, Tier>>, caps: TierSetup['caps'] = {}): TierSetup => ({ board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps })

function model(classes: readonly ClassAbbr[] = []): TierModel {
  const conv = conversionsFor(classes, 55)
  return { conv, melee: { level: 55, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 55) }
}

function sheet(rows: GearRow[], s: TierSetup, extra: Partial<BisOptions> = {}): BisSheet {
  const classes = extra.classes ?? []
  return buildBisSheet({ rows, setup: s, model: model(classes), classes, ...extra })
}
const at = (s: BisSheet, cell: PlanSlotId): BisSheet['cells'][number] => s.cells.find((c) => c.cell === cell) as BisSheet['cells'][number]
const buffs = (points: Partial<Record<'STR' | 'DEX', number>>, from = 'Rage'): BuffTotals => {
  const all = Object.entries(points).map(([key, amount]) => ({ key: key as 'STR', amount, percent: false, from: [from] }))
  return { points: all, percents: [], rows: all }
}

test("the character's own STR is the game's: Iksar WAR/MNK/SHM with Innate Eminence 7 is 99", () => {
  assert.equal(ownAttributes('Iksar', TRIO, 7).STR, 99)
  assert.equal(ownAttributes('Half-Elf', [], 0).STR, 70)
  assert.equal(ownAttributes('Half Elf', [], 0).AGI, 90)
  assert.equal(ownAttributes(null, [], 0).STR, 55, 'an unknown race counts the least any race has')
})

test("Planar Power raises the cap: the owner's window read 553", () => {
  const before = new Date(2026, 10, 20, 12).getTime()
  const ranked = rankAas([], { [HALF_ELF_AA]: 1, [PLANAR_POWER_AA]: 2 })
  const times = [before, before + 1, before + 2]
  assert.equal(statCapOf(ranked, times).value, 553)
  assert.equal(statCapOf(ranked, []).value, 520, 'the hard cap too')
  const view = aaCapView(ranked, times)
  assert.equal(view.total, 553)
  assert.equal(view.terms.reduce((n, t) => n + t.n, 0), view.total, 'the printed sum adds up')
})

test('buffs add to race and AAs, percents and other stats left out', () => {
  const haste = { key: 'HASTE' as const, amount: 40, percent: true, from: ['Celerity'] }
  const o = outsideStats({ race: 'Iksar', classes: TRIO, eminence: 7 }, [buffs({ STR: 67 }, 'Harnessing of Spirit'), { ...buffs({ STR: 51 }), percents: [haste] }])
  assert.equal(o.buffs.STR, 118)
  assert.equal(o.total.STR, 217)
  assert.equal(o.total.HASTE as unknown, undefined)
  assert.deepEqual(o.from.STR, ['Harnessing of Spirit', 'Rage'])
})

test('counting gear against the room left is the whole total counted, to the point', () => {
  for (const outside of [0, 217, 553, 700]) {
    const cap = roomFor(SOFT, { STR: outside }).STR
    for (const gear of [0, 100, 336, 337, 500]) {
      const whole = countedAmount(outside + gear, SOFT.STR) - countedAmount(outside, SOFT.STR)
      assert.ok(Math.abs(countedAmount(gear, cap) - whole) < 1e-9, `${String(outside)} + ${String(gear)}`)
    }
  }
})

const FIFTY = row('Fifty', 'WAIST', { STR: 50 })
const ARMOR = row('Armor', 'WAIST', { AC: 30 })

test('a 50 STR item scores more than armour under the cap and less past it, and past it STR still counts a fifth', () => {
  const lanes = setup({ STR: 'S', AC: 'S' })
  const score = (item: GearRow, outside: number): number => {
    const rest = at(sheet([row('Other', 'HEAD', { AC: 1 })], lanes, { statCaps: SOFT, outside: { STR: outside } }), 'WAIST').rest
    return cellScore(item, 'WAIST', { otherHaste: 0, rest }, { setup: lanes, model: model(), classes: [] }).score
  }
  assert.ok(score(FIFTY, 0) > score(ARMOR, 0))
  assert.ok(score(FIFTY, 600) < score(ARMOR, 600))
  assert.equal(score(FIFTY, 600), 64 * 50 * 0.2)
  assert.equal(score(FIFTY, 540), 64 * (13 + 37 * 0.2), 'the part under the cap counts in full')
})

test('the sheet stops buying STR at the cap and spends the slots on something else', () => {
  // Five slots and the two ANY cells: seven places for five STR items and five armour items, one copy each.
  const slots = ['WAIST', 'HEAD', 'ARMS', 'LEGS', 'FEET'] as const
  const rows = slots.flatMap((s) => [row(`${s} str`, s, { STR: 50 }, ['Lore Item']), row(`${s} ac`, s, { AC: 30 }, ['Lore Item'])])
  const buys = (outside: number): [str: number | undefined, ac: number | undefined] => {
    const { totals } = sheet(rows, setup({ STR: 'S', AC: 'S' }), { statCaps: SOFT, outside: { STR: outside } })
    return [totals.STR, totals.AC]
  }
  assert.deepEqual(buys(99), [250, 60], 'room for all of it: every STR item, armour in what is left')
  assert.deepEqual(buys(403), [150, 120], 'room for 150: three STR items, then armour')
  assert.deepEqual(buys(600), [100, 150], 'past it already: every armour item first, STR only where nothing else is left')
})

test('STA past its cap takes its HP, not the stated HP', () => {
  const classes: ClassAbbr[] = ['WAR']
  const lanes = setup({ HP: 'S' })
  const both = row('Both', 'WAIST', { STA: 20, HP: 100 })
  const s = sheet([both], lanes, { classes, statCaps: SOFT, outside: { STA: 600 } })
  const per = conversionsFor(classes, 55).hpPerSta
  const c = at(s, 'WAIST')
  const pick = c.pick ?? s.cells.find((x) => x.pick !== undefined)?.pick
  const expected = 64 * (100 + 20 * per * 0.2)
  assert.ok(s.cells.filter((x) => x.pick !== undefined).every((x) => Math.abs((x.pick?.score ?? 0) - expected) < 0.01), String(pick?.score))
})

test("a target the player types is the whole character's and hard; the cap itself as a target stays soft", () => {
  const one = [row('Str', 'WAIST', { STR: 50 }, ['Lore Item'])]
  const typed = sheet(one, setup({ STR: 'S' }, { STR: 300 }), { statCaps: SOFT, outside: { STR: 290 } })
  assert.equal(typed.total, 640, '10 points of room')
  const same = sheet(one, setup({ STR: 'S' }, { STR: 553 }), { statCaps: SOFT, outside: { STR: 553 } })
  assert.equal(same.total, 640, 'a fifth of 50')
})

test('worn endurance regen counts up to 15 (owner, 2026-12-12); a lower target of the player wins', () => {
  const regen = (['WAIST', 'HEAD', 'ARMS'] as const).map((s) => row(`${s} regen`, s, { END_REGEN: 10 }, ['Lore Item']))
  const ac = (['WAIST', 'HEAD', 'ARMS'] as const).map((s) => row(`${s} ac`, s, { AC: 1 }, ['Lore Item']))
  const only = sheet(regen, setup({ END_REGEN: 'S' }))
  assert.equal(only.total, 64 * 15)
  assert.equal(sheet([...regen, ...ac], setup({ END_REGEN: 'S', AC: 'F' })).totals.AC, 3, 'the armour is not passed over for regen past 15')
  assert.equal(sheet(regen, setup({ END_REGEN: 'S' }, { END_REGEN: 5 })).total, 64 * 5)
  assert.equal(sheet(regen, setup({ END_REGEN: 'S' }, { END_REGEN: 40 })).total, 64 * 15, "the game's cap holds above it")
})

test('the words: what counts, why, and the totals row', () => {
  assert.equal(termText(FIFTY, { chip: 'STR', value: 50 }), 'STR +50')
  assert.equal(termText(FIFTY, { chip: 'STR', value: 50, counted: 10 }), 'STR +50, counts 10')
  const c = at(sheet([FIFTY], setup({ STR: 'S' }), { statCaps: SOFT, outside: { STR: 600 } }), 'WAIST')
  assert.equal(pastCapText('Sword', [{ chip: 'STR', value: 31, counted: 28.53 }], c.rest?.rules), 'Sword: the sheet counts 28.5 of its 31 STR (STR past your cap counts 20%).')
  assert.equal(pastCapText('Sword', [{ chip: 'STR', value: 31 }], c.rest?.rules), undefined)
  // The hover's short line (owner, 2026-12-14: "too much going on here"): the amounts, rounded; the why is its hover.
  const hp = { chip: 'HP' as const, value: 170.5, counted: 100.1 }
  const str = { chip: 'STR' as const, value: 31, counted: 6.2 }
  const one = capsLine([{ who: 'next best', name: 'Frame', terms: [hp, str, { chip: 'AC', value: 30 }] }], c.rest?.rules)
  assert.equal(one?.text, 'Caps: counts 100 of 171 HP, 6 of 31 STR')
  assert.match(one?.title ?? '', /^Frame: the sheet counts 100\.1 of its 170\.5 HP/)
  assert.equal(capsLine([{ who: 'next best', name: 'Frame', terms: [str] }, { who: 'worn', name: 'Plate', terms: [{ chip: 'STR', value: 20, counted: 4 }] }], c.rest?.rules)?.text, 'Caps: next best counts 6 of 31 STR; worn counts 4 of 20 STR')
  assert.equal(capsLine([{ who: 'worn', name: 'Plate', terms: [{ chip: 'STR', value: 20 }] }], c.rest?.rules), undefined, 'no cap cut anything')
  assert.equal(capsLine([{ who: 'next best', name: 'Frame', terms: [] }, { who: 'worn', name: 'Plate', terms: [{ chip: 'STR', value: 42, counted: 5 }] }], c.rest?.rules)?.text, 'Caps: worn counts 5 of 42 STR', 'the worn item alone is named')
  const outside = outsideStats({ race: 'Iksar', classes: TRIO, eminence: 7 }, [buffs({ STR: 118 })])
  const [r] = totalsRows({ STR: 406 }, { STR: 285 }, setup({ STR: 'S' }), { defaults: { STR: 553 }, outside })
  assert.equal(r.outside, '+217')
  assert.equal(r.withBuffs, '623')
  assert.equal(r.cap, '553 capped')
  assert.equal(r.wornReached, false)
  assert.equal(r.outsideWhy, 'Iksar, your classes and Innate Eminence: 99. Buffs: 118 (Rage).')
})

test('best with buffs: the gear plus what the buffs give, every stat, and what counts past the cap (owner, 2026-12-12)', () => {
  const haste = { key: 'HASTE' as const, amount: 40, percent: true, from: ['Celerity'] }
  const speed = { key: 'MOVEMENT_SPEED' as const, amount: 55, percent: true, from: ['Spirit of Wolf'] }
  const ac = { key: 'AC' as const, amount: 15, percent: false, from: ['Rage'] }
  const sta = { key: 'STA' as const, amount: 10, percent: false, from: ['Stamina'] }
  const outside = outsideStats({ race: 'Iksar', classes: TRIO, eminence: 7 }, [{ points: [...buffs({ STR: 118 }).points, ac, sta], percents: [haste, speed], rows: [] }])
  const m = model(['WAR'])
  const given = loadoutTotals([{ stats: outside.buffStats }], m, { board: uniformBoard('C'), split: false })
  const rows = totalsRows({ STR: 406, AC: 700, HP: 2000 }, {}, setup({ STR: 'S', AC: 'S', HP: 'S', HASTE: 'A', ATTACK: 'B' }), { defaults: { STR: 553 }, outside, buffs: given, over: 0.2 })
  const of = (chip: TierChip): (string | undefined)[] => {
    const x = rows.find((y) => y.chip === chip)
    return [x?.outside, x?.withBuffs, x?.outsideWhy]
  }
  assert.deepEqual(of('AC'), ['+15', '715', `Buffs: Rage. ${ITEM_AC_NOTE}`], 'AC is item AC, not the inventory window\'s (owner, 2026-12-14)')
  assert.equal(rows.find((y) => y.chip === 'AC')?.labelWhy, ITEM_AC_NOTE)
  assert.deepEqual(of('HASTE'), ['+40%', '40%', 'Buffs: Celerity.'], 'a stat only the buffs give has its row')
  assert.equal(of('HP')[1], String(Math.round(2000 + 10 * m.conv.hpPerSta)), 'STA from buffs counts as its HP')
  assert.equal(rows.find((y) => y.chip === 'STR')?.withBuffsWhy, '567 counts: past 553 a point counts 20%.')
  assert.equal(rows.find((y) => y.chip === 'ATTACK'), undefined, 'nothing gives it: no row')
  assert.equal(totalsRows({ AC: 5 }, {}, setup({ AC: 'S' }))[0].withBuffs, '5')
})

test('the totals row: the change from worn, neutral once both are at the cap, and how full the cap is', () => {
  const outside = outsideStats({ race: 'Iksar', classes: TRIO, eminence: 7 }, [buffs({ STR: 200 })])
  const rows = totalsRows({ STR: 265, AC: 712, END_REGEN: 16, HASTE: 0 }, { STR: 326, AC: 582, END_REGEN: 28, HASTE: 51 }, setup({ STR: 'S', AC: 'S', END_REGEN: 'B', HASTE: 'A' }), { defaults: { STR: 553, END_REGEN: 15 }, outside, over: 0.2 })
  const of = (chip: TierChip): unknown[] => {
    const x = rows.find((y) => y.chip === chip)
    return [x?.diff, x?.ahead, x?.fill]
  }
  assert.deepEqual(of('AC'), ['+130', 'best', undefined])
  assert.deepEqual(of('HASTE'), ['\u221251%', 'worn', undefined])
  assert.deepEqual(of('STR'), ['\u221261', 'same', 1], '564 and 625 are both past 553')
  assert.deepEqual(of('END_REGEN'), ['\u221212', 'same', 1], '16 and 28 are both past 15')
  assert.equal(totalsRows({ STR: 254 }, {}, setup({ STR: 'S' }), { defaults: { STR: 553 }, outside: outsideStats({ race: 'Iksar', classes: TRIO, eminence: 7 }, []) })[0].fill, 353 / 553)
})

test('Count my buffs is on by default, for a store written before it too', () => {
  assert.equal(defaultBisPrefs().countBuffs, true)
  assert.equal(sanitizeBisPrefs({}).countBuffs, true)
  assert.equal(sanitizeBisPrefs({ countBuffs: false }).countBuffs, false)
})

test("pastCapPoints takes STA's surplus off once: its HP is already priced past HP's own cap", async () => {
  const { pastCapPoints } = await import('../src/shared/planner/bisCaps')
  // HP capped hard at 1500 (past it, nothing), STA folded into HP (10 HP a point) with a soft cap at 100 (a fifth).
  const rules = { caps: new Map([['HP', { value: 1500, over: 0 }]]), perValue: new Map([['HP', 1]]), folded: [{ attr: 'STA', chip: 'HP', cap: { value: 100, over: 0.2 }, perPoint: 10 }], hastePerPercent: 0 }
  const item = { key: 'sta', copies: 1, twoHand: false, terms: [{ chip: 'HP', value: 200, points: 200 }], haste: 0, attrs: { STA: 20 } }
  const past = (hp: number, sta: number): number => pastCapPoints(item as never, 200, { totals: new Map([['HP', hp]]), attrs: new Map([['STA', sta]]) }, rules as never)
  assert.equal(past(2000, 150), 0, 'HP past its hard cap: the item adds nothing, not less than nothing')
  assert.equal(past(1000, 150), 200 - 20 * 10 * 0.8, 'HP under its cap: only the STA cap prices the surplus')
  // A soft HP cap leaves a fifth of the HP, and of that the STA cap keeps a fifth.
  const soft = { ...rules, caps: new Map([['HP', { value: 1500, over: 0.2 }]]) }
  assert.ok(Math.abs(pastCapPoints(item as never, 200, { totals: new Map([['HP', 2000]]), attrs: new Map([['STA', 150]]) }, soft as never) - 200 * 0.2 * 0.2) < 1e-9)
})
