// MANA AS TWO CHIPS on the Best in slot board (owner, 2026-12-16: "let's split Mana (with INT/WIS) into two options:
// Mana(with INT) and Mana(with WIS)"): an item's plain Mana counts once, in the higher lane; both in one lane score as
// the one chip before them did; every board, list and line of text from before still reads.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { activeSetup, defaultBisPrefs, readBisPrefs, readSavedBoards, sanitizeBisPrefs, sanitizeSaved, withPasted, writeBisPrefs, writeSavedBoards } from '../src/renderer/src/features/gear/bisPrefs'
import { chipHint, compareRows, termText, totalsRows } from '../src/renderer/src/features/gear/bisText'
import { noManaText } from '../src/renderer/src/features/gear/bisManaText'
import type { ClassAbbr } from '../src/shared/classCombo'
import { aimSetup, aimsInForce } from '../src/shared/planner/aimStats'
import { cappedValue, countedBeside, pastCapPoints, restOfEach, sumLoadout, type CapCandidate, type CapRules } from '../src/shared/planner/bisCaps'
import { buildBisSheet, cellScore } from '../src/shared/planner/bisSheet'
import { skillModParts } from '../src/shared/planner/bisSkillMods'
import type { GearRow } from '../src/shared/planner/gear'
import { BOARD_STATS, activeChips, boardFromText, boardToText, chipLabel, laneOf, scoredChips, tierWeight, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { TIER_PRESETS, defaultBoard } from '../src/shared/planner/tierDefaults'
import { buildTierModel, conversionsFor, deriveChips, round3, tierScore, tierTerms, withMana, type TierModel } from '../src/shared/planner/tierWeights'
import { tierLens, tieredStats } from '../src/shared/zoneLootStats'

const setup = (lanes: Partial<Record<TierChip, Tier>>, over: Partial<TierSetup> = {}): TierSetup => ({ board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {}, ...over })

/** Units of 1: points read as lane weight x value (S 64, A 16, C 1). INT and WIS give 11.25 mana a point at 60. */
function flatModel(classes: readonly ClassAbbr[] = []): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, melee: { level: 60, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

function row(name: string, stats: GearRow['stats'], over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['HEAD'], classes: [], races: ['ALL'], flags: ['Lore Item'], quest: false, playerCrafted: false, stats, effects: [], ...over }
}

const ITEM = row('Circlet', { MP: 100, INT: 4, WIS: 8 }) // INT 45 mana, WIS 90

/** The flat model with `stat` as the one that gives mana: classes that cast from both never add the two (manaHighest.test.mts). */
const sided = (stat: 'INT' | 'WIS'): TierModel => withMana(flatModel(), stat)

test('the board draws two Mana chips, and scores one Mana while they share a lane', () => {
  assert.deepEqual(activeChips(false).filter((c) => c.startsWith('MANA')).map(chipLabel), ['Mana (with INT)', 'Mana (with WIS)', 'Mana regen'])
  const mana = (s: TierSetup): string[] => scoredChips(s).filter((c) => c.startsWith('MANA') && c !== 'MANA_REGEN')
  assert.deepEqual(mana(setup({ MANA_INT: 'B', MANA_WIS: 'B' })), ['MANA'])
  assert.deepEqual(mana(setup({ MANA_INT: 'B', MANA_WIS: 'A' })), ['MANA_INT', 'MANA_WIS'])
})

test('FLAT MANA COUNTS ONCE: at the higher lane, the other chip adds only its attribute', () => {
  const model = sided('WIS')
  const score = (int: Tier, wis: Tier, side: 'INT' | 'WIS'): number => tierScore(ITEM, { model: sided(side), setup: setup({ MANA_INT: int, MANA_WIS: wis }) })
  // Only the attribute that gives mana is in a score, whatever tier the other's chip is in.
  assert.deepEqual([score('S', 'S', 'INT'), score('S', 'S', 'WIS')], [64 * (100 + 45), 64 * (100 + 90)])
  assert.deepEqual([score('S', 'C', 'INT'), score('S', 'C', 'WIS')], [64 * (100 + 45), 64 * 100 + 90])
  assert.deepEqual([score('C', 'S', 'INT'), score('C', 'S', 'WIS')], [64 * 100 + 45, 64 * (100 + 90)])
  assert.deepEqual([score('S', 'Off', 'INT'), score('S', 'Off', 'WIS')], [64 * (100 + 45), 64 * 100])
  assert.deepEqual([score('Off', 'A', 'INT'), score('Off', 'A', 'WIS')], [16 * 100, 16 * (100 + 90)])
  assert.equal(score('Off', 'Off', 'INT'), 0)
  const flat = row('Flat', { MP: 100 })
  for (const [int, wis] of [['S', 'S'], ['S', 'C'], ['C', 'S'], ['S', 'Off'], ['Off', 'S']] as const) {
    const terms = tierTerms(flat, { model, setup: setup({ MANA_INT: int, MANA_WIS: wis }) })
    assert.deepEqual(terms.map((t) => [t.value, t.points]), [[100, 6400]], `${int}/${wis}: one term, once`)
  }
  // Only INT on it, and WIS in the higher lane: no phantom plain Mana.
  assert.deepEqual(tierTerms(row('Int', { INT: 4 }), { model: sided('INT'), setup: setup({ MANA_INT: 'C', MANA_WIS: 'S' }) }).map((t) => [t.chip, t.value]), [['MANA_INT', 45]])
})

const corpus = buildGearIndex(itemsJson as unknown as ItemDbFile).rows

test('over the item data, both chips in one lane score as the one chip did: INT, WIS, both, melee, no class', () => {
  const rows = corpus.filter((r) => r.worn?.stats === undefined)
  /** The one chip's score, as it was: plain Mana and both attributes at one weight. */
  const was = (r: GearRow, tier: Exclude<Tier, 'Off'>, { conv, units }: TierModel): number => {
    const { MP = 0, INT = 0, WIS = 0 } = r.stats
    return round3((tierWeight(tier, 4) * (MP + (WIS * conv.manaPerWis + INT * conv.manaPerInt))) / units.MANA)
  }
  for (const classes of [['WIZ'], ['DRU'], ['WIZ', 'CLR', 'SHD'], ['WAR', 'MNK', 'ROG'], []] as ClassAbbr[][]) {
    const model = buildTierModel(corpus, classes, 55)
    for (const tier of ['S', 'B', 'F'] as const) {
      const before = rows.map((r) => was(r, tier, model))
      assert.deepEqual(rows.map((r) => tierScore(r, { model, setup: setup({ MANA_INT: tier, MANA_WIS: tier }) })), before, `${classes.join('/')} ${tier}`)
      assert.ok(before.filter((n) => n !== 0).length > 500, 'items with mana')
    }
  }
})

test('defaults: an attribute no picked class casts from starts Unassigned, and that changes no score', () => {
  const lanes = (...classes: ClassAbbr[]): Tier[] => [defaultBoard('classes', classes).MANA_INT, defaultBoard('classes', classes).MANA_WIS]
  assert.deepEqual([lanes('WIZ'), lanes('CLR'), lanes('WIZ', 'PAL'), lanes('WAR', 'MNK'), lanes()], [['S', 'Off'], ['Off', 'S'], ['S', 'S'], ['Off', 'Off'], ['C', 'C']])
  for (const preset of TIER_PRESETS) {
    for (const classes of [['WIZ'], ['DRU'], ['SHD', 'WAR']] as ClassAbbr[][]) {
      const board = defaultBoard(preset, classes)
      const lane = laneOf(board, 'MANA')
      const model = flatModel(classes)
      const was = { ...board, MANA_INT: lane, MANA_WIS: lane }
      for (const r of corpus.slice(0, 800)) assert.equal(tierScore(r, { model, setup: setup(board) }), tierScore(r, { model, setup: setup(was) }), `${preset} ${r.name}`)
    }
  }
})

// ---- what was saved or written before ------------------------------------------------------------

/** A board as the app stored it before the two chips. */
const oldBoard = (mana: Tier): Record<string, Tier> => {
  const { MANA_INT: _i, MANA_WIS: _w, ...rest } = { ...uniformBoard('D'), DEX: 'S' as const }
  return { ...rest, MANA: mana }
}

test('a board stored before the split loads as both chips in that lane, its Mana cap and target kept', () => {
  const p = sanitizeBisPrefs({ board: oldBoard('A'), caps: { MANA: 3000 }, aims: { MANA: 2500, INT: 400 } })
  assert.deepEqual([p.board?.MANA_INT, p.board?.MANA_WIS, p.board?.DEX, p.board?.AC], ['A', 'A', 'S', 'D'])
  assert.deepEqual([p.caps, p.aims], [{ MANA: 3000 }, { MANA: 2500, INT: 400 }])
  const [saved] = sanitizeSaved([{ name: 'Mine', board: oldBoard('Off'), step: 4, caps: { MANA: 10 } }])
  assert.deepEqual([saved.board.MANA_INT, saved.board.MANA_WIS, saved.caps], ['Off', 'Off', { MANA: 10 }])
  assert.equal(sanitizeBisPrefs({ board: { ...oldBoard('A'), MANA_INT: 'S', MANA_WIS: 'F' } }).board?.MANA_WIS, 'F', 'lanes of their own win')
  assert.equal(sanitizeBisPrefs({ board: { ...oldBoard('A'), MANA: 'Q' } }).board, null)
})

test('what is stored keeps the one MANA lane an older app needs, and reads back as it was', () => {
  const held = new Map<string, string>()
  const was = (globalThis as { localStorage?: unknown }).localStorage
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => held.set(k, v) } })
  try {
    const board = { ...uniformBoard('D'), MANA_INT: 'C' as const, MANA_WIS: 'A' as const }
    const prefs = { ...defaultBisPrefs(), board }
    writeBisPrefs(prefs)
    writeSavedBoards([{ name: 'Mine', board, step: 4, split: false, caps: {} }])
    assert.deepEqual([...held.values()].map((v) => v.match(/"MANA":"(\w)"/)?.[1]), ['A', 'A'])
    assert.deepEqual(readBisPrefs(), prefs)
    assert.deepEqual(readSavedBoards()[0].board, board)
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: was })
  }
})

test('board text: one lane is the old line to the letter; two lanes add two letters an older app does not read', () => {
  const one = boardToText(setup({ DEX: 'S', MANA_INT: 'B', MANA_WIS: 'B' }, { caps: { MANA: 3000 } }))
  assert.equal(one, 'bis2:4:xxxxxxSxxxxxxxBxxxxxxxxxxx;MANA=3000')
  assert.deepEqual([boardFromText(one)?.lanes.MANA_INT, boardFromText(one)?.lanes.MANA_WIS, boardFromText(one)?.caps], ['B', 'B', { MANA: 3000 }])
  const two = setup({ DEX: 'S', MANA_INT: 'B', MANA_WIS: 'A' })
  const line = boardToText(two)
  assert.equal(line, 'bis2:4:xxxxxxSxxxxxxxAxxxxxxxxxxxBA', 'the old place holds the higher lane')
  assert.deepEqual(withPasted(defaultBisPrefs(), [], line)?.board, two.board)
})

// ---- one cap and one target ----------------------------------------------------------------------

test('one Mana cap holds the two chips together, the higher lane filling it first; a card is what its item adds', () => {
  const s = setup({ MANA_INT: 'S', MANA_WIS: 'C' }, { caps: { MANA: 200 } })
  const cell = (stats: GearRow['stats']): CapCandidate => ({ key: JSON.stringify(stats), copies: 9, twoHand: false, haste: 0, attrs: stats, terms: tierTerms(row('x', stats), { model: flatModel(), setup: s }) })
  const cap = { value: 200, over: 0 }
  const rules: CapRules = { caps: new Map([['MANA_INT', cap], ['MANA_WIS', cap]]), pair: { high: 'MANA_INT', low: 'MANA_WIS' }, perValue: new Map([['MANA_INT', 64], ['MANA_WIS', 1]]), hastePerPercent: 0 }
  const worth = (picks: CapCandidate[]): number => cappedValue(picks.map((p) => ({ list: [p], isPrimary: false, isSecondary: false })), picks.map(() => 0), rules)
  assert.equal(worth([cell({ MP: 150, WIS: 8 })]), 64 * 150 + 50, '150 plain, then 50 of the 90 WIS gives')
  const picks = [cell({ MP: 60, WIS: 16 }), cell({ INT: 8, WIS: 4 }), cell({ MP: 100, INT: 2 }), cell({ MP: -30, WIS: 2 })]
  restOfEach(picks, rules).forEach((rest, i) => {
    const { terms, attrs } = picks[i]
    const card = terms.reduce((sum, t) => sum + (t.points * countedBeside(t, attrs, rest, terms)) / t.value, 0)
    assert.ok(Math.abs(card - (worth(picks) - worth(picks.filter((_, j) => j !== i)))) < 1e-6, `item ${String(i)}`)
  })
  // Past the cap the lower lane is worth nothing; the higher still pushes it out.
  const sums = sumLoadout(picks.map((p) => ({ list: [p], isPrimary: false, isSecondary: false })), picks.map(() => 0), { ...rules, caps: new Map([['MANA_INT', { value: 400, over: 0 }], ['MANA_WIS', { value: 400, over: 0 }]]) })
  assert.equal(pastCapPoints(cell({ MP: 10, WIS: 8 }), 64 * 10 + 90, sums, { ...rules, caps: new Map([['MANA_INT', { value: 400, over: 0 }], ['MANA_WIS', { value: 400, over: 0 }]]) }), 640)
})

test('the sheet stops buying Mana at the one cap, whichever chip it comes from', () => {
  const slots = ['HEAD', 'ARMS', 'LEGS', 'FEET'] as const
  const rows = slots.flatMap((s) => [row(`${s} wis`, { WIS: 8 }, { slots: [s] }), row(`${s} mana`, { MP: 90 }, { slots: [s] }), row(`${s} ac`, { AC: 5 }, { slots: [s] })])
  const s = setup({ MANA_INT: 'S', MANA_WIS: 'B', AC: 'F' }, { caps: { MANA: 360 } })
  const sheet = buildBisSheet({ rows, setup: s, model: flatModel(), classes: [] })
  const names = sheet.cells.flatMap((c) => c.pick?.row.name ?? [])
  assert.equal(names.filter((n) => n.endsWith('mana')).length, 4, names.join(', '))
  assert.equal(names.filter((n) => n.endsWith('wis')).length, 0, 'the cap is full')
  assert.equal(sheet.totals.MANA, 360)
  const total = totalsRows(sheet.totals, {}, s).filter((r) => r.chip === 'MANA')
  assert.deepEqual(total.map((r) => [r.label, r.tier, r.best, r.capValue, r.capped]), [['Mana (with INT/WIS)', 'S', '360', 360, true]], 'one row, one target')
  assert.match(total[0].labelWhy ?? '', /Mana \(with INT\) is in S, Mana \(with WIS\) is in B; plain Mana counts once, in S\./)
})

test('a target on INT, WIS or Mana takes its own lane; one on an attribute these classes cannot use keeps the lane it had', () => {
  const lanes = (s: TierSetup): [string, number][] => aimsInForce(s, { MANA: 1000, INT: 500, WIS: 500 }).map((a) => [a.stat, a.weight])
  assert.deepEqual(lanes(setup({ MANA_INT: 'A', MANA_WIS: 'S' })), [['MANA', 1], ['WIS', 1], ['INT', 0.25]])
  const wiz = activeSetup(defaultBisPrefs(), ['WIZ'])
  assert.deepEqual(lanes(wiz).map(([s]) => s), ['MANA', 'INT'])
  assert.deepEqual(lanes(aimSetup(wiz, conversionsFor(['WIZ'], 55))), [['MANA', 1], ['WIS', 1], ['INT', 1]], '"553 all stats" still asks for WIS')
  const off = setup({ MANA_INT: 'S' })
  assert.equal(aimSetup(off, conversionsFor(['WIZ', 'CLR'], 55)), off, 'a chip these classes can use, put in Unassigned by the player, stays there')
})

// ---- the other readers ---------------------------------------------------------------------------

test('Channeling counts at the Mana chip of the attribute the classes cast from', () => {
  const part = (classes: ClassAbbr[], int: Tier, wis: Tier): [string, number] | undefined => {
    const model = flatModel(classes)
    const [p] = skillModParts([{ skill: 'Channeling', percent: 5 }], { setup: setup({ SKILL_MOD: 'C', MANA_INT: int, MANA_WIS: wis }), units: model.units, conv: model.conv })
    return p === undefined ? undefined : [p.chip, round3(p.points / p.amount)]
  }
  assert.deepEqual(part(['WIZ'], 'C', 'S'), ['MANA_INT', 1])
  assert.deepEqual(part(['CLR'], 'C', 'S'), ['MANA_WIS', 64])
  assert.deepEqual(part(['CLR', 'WIZ'], 'A', 'C'), ['MANA_INT', 16], 'both cast: the one worth more here')
  assert.deepEqual(part(['CLR', 'WIZ'], 'A', 'A'), ['MANA', 16])
  assert.equal(part(['WIZ'], 'Off', 'S'), undefined)
  assert.equal(part(['WAR'], 'S', 'A'), undefined)
})

test('the words name the right attribute', () => {
  const s = setup({ MANA_INT: 'S', MANA_WIS: 'C' })
  const model = sided('INT')
  const { terms } = cellScore(ITEM, 'HEAD', { otherHaste: 0 }, { setup: s, model, classes: [] })
  assert.deepEqual(terms.map((t) => termText(ITEM, t)), ['Mana +145 (INT 4)'], 'WIS gives nothing here, so no reason names it')
  const compare = (m: TierModel, mana: 'INT' | 'WIS'): string[][] =>
    compareRows(m.valuesOf(ITEM), m.valuesOf(row('Bare', { MP: 10 })), s, { ratioShown: () => false, best: ITEM, mana }).map((r) => [r.label, r.best, r.worn, r.diff])
  assert.deepEqual(compare(model, 'INT'), [['Mana', '+145 (INT 4)', '+10', '+135']])
  const wis = sided('WIS')
  assert.deepEqual(cellScore(ITEM, 'HEAD', { otherHaste: 0 }, { setup: s, model: wis, classes: [] }).terms.map((t) => termText(ITEM, t)), ['Mana +100', 'WIS inside Mana +90 (WIS 8)'])
  assert.deepEqual(compare(wis, 'WIS'), [['Mana', '+100', '+10', '+90'], ['WIS inside Mana', '+90 (WIS 8)', '-', '+90']])
  const wiz = conversionsFor(['WIZ'], 60)
  assert.equal(noManaText('MANA_INT', wiz), undefined)
  assert.equal(noManaText('MANA_WIS', wiz), "Your classes get no mana from WIS: this counts an item's plain Mana only.")
  assert.match(chipHint('MANA_INT', wiz, 60) ?? '', /^Plain Mana, and 11\.3 mana a point of INT .* plain Mana counts once/)
  assert.match(chipHint('MANA_WIS', wiz, 60) ?? '', /^Your classes get no mana from WIS/)
})

test('the Zone loot overlay reads INT and WIS in their own lanes, plain Mana in the higher', () => {
  const board = { ...uniformBoard('Off'), MANA_INT: 'C' as const, MANA_WIS: 'A' as const }
  const stats = ['INT', 'WIS', 'MANA'].map((key) => ({ key, value: 5 }))
  const read = (classes: ClassAbbr[]): string[] => tieredStats(stats, tierLens(board, classes, false), 5).map((s) => `${s.key} ${s.tier}`)
  assert.deepEqual(read(['WIZ', 'CLR']), ['WIS A', 'MANA A', 'INT C'])
  assert.deepEqual(read(['WIZ']), ['MANA A', 'INT C'])
})
