// ONLY THE HIGHER OF INT AND WIS GIVES MANA (owner, 2026-12-16: "NOTE the game supposedly uses your best highest state for
// mana, so if you have 300 int and 200 wis, it uses the int and the wis does nothing"; shared/planner/manaStat.ts and
// bisMana.ts): for classes that cast from both, the sheet's attribute is the higher one in that very sheet, the other's
// points give 0 mana everywhere, and the sheet is the best there is under that rule. Classes that cast from one attribute
// are untouched.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { higherText, manaBoardNote, manaRowName, noManaText } from '../src/renderer/src/features/gear/bisManaText'
import { chipHint, termText, totalsRows } from '../src/renderer/src/features/gear/bisText'
import type { ClassAbbr } from '../src/shared/classCombo'
import { aimSetup } from '../src/shared/planner/aimStats'
import { buildBisSheet, cellScore, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import { skillModParts } from '../src/shared/planner/bisSkillMods'
import type { GearRow } from '../src/shared/planner/gear'
import { castsFromBoth, higherMana, manaStatOf, manaTotals, oneMana, otherMana, startingMana } from '../src/shared/planner/manaStat'
import type { ManaStat } from '../src/shared/planner/roleWeights'
import { HARD_STAT_CAPS, countedAmount } from '../src/shared/planner/statCaps'
import { ownAttributes } from '../src/shared/planner/statOutside'
import { BOARD_STATS, tierWeight, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { defaultBoard } from '../src/shared/planner/tierDefaults'
import { buildTierModel, conversionsFor, deriveChips, tierTerms, withMana, type TierModel } from '../src/shared/planner/tierWeights'
import { tierLens, tieredStats } from '../src/shared/zoneLootStats'

const setup = (lanes: Partial<Record<TierChip, Tier>>, caps: TierSetup['caps'] = {}): TierSetup => ({ board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps })
const DUAL: readonly ClassAbbr[] = ['CLR', 'WIZ']

function flatModel(classes: readonly ClassAbbr[]): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, melee: { level: 60, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

const row = (name: string, stats: GearRow['stats'], over: Partial<GearRow> = {}): GearRow => ({ key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['HEAD'], classes: [], races: ['ALL'], flags: ['Lore Item'], quest: false, playerCrafted: false, stats, effects: [], ...over })

const wornOf = (sheet: BisSheet): (GearRow | undefined)[] => sheet.cells.map((c) => (c.cell === 'AMMO' ? undefined : c.pick?.row))

/** The sheet's attribute is the higher one in it, by its own numbers and by adding the cards up. */
function assertHonest(sheet: BisSheet, opts: BisOptions, label: string): ManaStat {
  assert.ok(sheet.mana !== undefined, label)
  const totals = manaTotals(wornOf(sheet), opts.outside)
  assert.deepEqual(sheet.mana.totals, totals, label)
  const caps = opts.statCaps ?? HARD_STAT_CAPS
  const of = (s: ManaStat): number => countedAmount(totals[s], caps[s])
  assert.ok(of(sheet.mana.stat) >= of(otherMana(sheet.mana.stat)), `${label}: ${sheet.mana.stat} of ${JSON.stringify(totals)}`)
  return sheet.mana.stat
}

test('the rule: one side gives mana, the other 0; classes that cast from one attribute have no sides', () => {
  const both = conversionsFor(DUAL, 60)
  assert.ok(castsFromBoth(both) && castsFromBoth(conversionsFor([], 60)))
  const int = oneMana(both, 'INT')
  assert.deepEqual([int.manaPerInt, int.manaPerWis, int.idle], [11.25, 0, { stat: 'WIS', perPoint: 11.25 }])
  assert.deepEqual(oneMana(int, 'WIS'), oneMana(both, 'WIS'), 'a side can be changed')
  assert.deepEqual([manaStatOf(int), manaStatOf(both), manaStatOf(conversionsFor(['SHM'], 60)), manaStatOf(conversionsFor(['WAR'], 60))], ['INT', undefined, 'WIS', undefined])
  for (const classes of [['WIZ'], ['CLR', 'WAR'], ['WAR', 'MNK'], ['WIZ', 'SHD', 'BRD']] as ClassAbbr[][]) {
    const conv = conversionsFor(classes, 60)
    assert.equal(oneMana(conv, 'WIS'), conv)
    const model = flatModel(classes)
    assert.equal(withMana(model, 'WIS'), model, classes.join('/'))
  }
  const model = flatModel(DUAL)
  assert.equal(withMana(withMana(model, 'INT'), 'WIS'), withMana(model, 'WIS'), 'one model a side')
})

test('"300 int and 200 wis": the higher total on the whole character, each under its cap, a worn effect once', () => {
  assert.equal(higherMana({ INT: 300, WIS: 200 }, HARD_STAT_CAPS, 'WIS'), 'INT')
  assert.equal(higherMana({ INT: 300, WIS: 300 }, HARD_STAT_CAPS, 'WIS'), 'WIS', 'level: either gives the same')
  assert.equal(higherMana({ INT: 560, WIS: 530 }, HARD_STAT_CAPS, 'WIS'), 'WIS', 'both at the hard cap')
  const gear = [row('a', { INT: 20, WIS: 5 }), undefined, row('b', { WIS: 10 })]
  assert.deepEqual(manaTotals(gear, { INT: 100, WIS: 110 }), { INT: 120, WIS: 125 })
  assert.equal(startingMana(['WIZ', 'ENC', 'CLR']), 'INT')
  assert.equal(startingMana(['CLR', 'DRU', 'WIZ']), 'WIS')
})

test('a built model never adds the two, picked classes or none, and both sides share one Mana unit', () => {
  const rows = Array.from({ length: 40 }, (_, i) => row(`r${String(i)}`, { MP: 10, INT: 10, WIS: i % 2 === 0 ? 20 : 4 }))
  for (const classes of [DUAL, [] as ClassAbbr[]]) {
    const model = buildTierModel(rows, classes, 60)
    assert.ok(manaStatOf(model.conv) !== undefined)
    const [int, wis] = (['INT', 'WIS'] as const).map((s) => withMana(model, s))
    assert.equal(int.units, wis.units)
    assert.deepEqual([int.valuesOf(rows[0]).MANA, wis.valuesOf(rows[0]).MANA], [10 + 112.5, 10 + 225])
  }
})

// ---- the search ----------------------------------------------------------------------------------

/** A small deterministic random source. */
function rng(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

const SLOTS = ['HEAD', 'ARMS', 'LEGS', 'FEET'] as const

/** Every loadout's true worth, the higher attribute giving the mana: the best by brute force. */
function bestByHand(rows: readonly GearRow[], opts: BisOptions, worth: (worn: readonly GearRow[]) => number): number {
  let best = Number.NEGATIVE_INFINITY
  const walk = (i: number, worn: GearRow[]): void => {
    if (i === SLOTS.length) {
      best = Math.max(best, worth(worn))
      return
    }
    for (const r of rows.filter((x) => x.slots[0] === SLOTS[i])) walk(i + 1, [...worn, r])
  }
  walk(0, [])
  return best
}

test('THE SHEET IS THE BEST UNDER THE RULE: against every loadout there is, in one lane, two lanes and with one chip', () => {
  const next = rng(7)
  const n = (max: number): number => Math.floor(next() * max)
  const lanes: Partial<Record<TierChip, Tier>>[] = [{ MANA_INT: 'B', MANA_WIS: 'B' }, { MANA_INT: 'B', MANA_WIS: 'D' }, { MANA_INT: 'D', MANA_WIS: 'B' }, { MANA_INT: 'B' }, { MANA_WIS: 'B' }]
  let flips = 0
  let short = 0
  for (let k = 0; k < 120; k++) {
    const rows = SLOTS.flatMap((s, i) => Array.from({ length: 3 }, (_, j) => row(`${s}${String(j)}k${String(k)}`, { MP: n(60), INT: n(16), WIS: n(16), AC: n(50) }, { slots: [s], key: `i${String(i)}${String(j)}` })))
    const outside = { INT: 80 + n(40), WIS: 80 + n(40) }
    const s = setup({ ...lanes[k % lanes.length], AC: 'A' })
    const model = flatModel(DUAL)
    const opts: BisOptions = { rows, setup: s, model, classes: DUAL, outside }
    const sheet = buildBisSheet(opts)
    const stat = assertHonest(sheet, opts, `run ${String(k)}`)
    if (stat !== startingMana(DUAL)) flips++
    const worth = (worn: readonly (GearRow | undefined)[]): number => {
      const totals = manaTotals(worn, outside)
      const of = (side: ManaStat): number => {
        const m = withMana(model, side)
        const gear = worn.reduce((sum, r) => sum + (r === undefined ? 0 : tierTerms(r, { model: m, setup: s, slot: 'HEAD', classes: DUAL }).reduce((t, x) => t + x.points, 0)), 0)
        return gear + outside[side] * 11.25 * tierWeight(s.board[`MANA_${side}`], 4)
      }
      const higher = higherMana(totals, HARD_STAT_CAPS, 'INT')
      return totals.INT === totals.WIS ? Math.max(of('INT'), of('WIS')) : of(higher)
    }
    // With the Any cells' two picks held, no other choice in the four slots is worth more.
    const any = sheet.cells.filter((c) => c.cell.startsWith('ANY')).flatMap((c) => c.pick?.row ?? [])
    const free = rows.filter((r) => !any.some((a) => a.key === r.key))
    const best = bestByHand(free, opts, (worn) => worth([...worn, ...any]))
    const got = worth(wornOf(sheet))
    if (got < best - 0.5) short++
    assert.ok(got >= best * 0.98, `run ${String(k)} ${JSON.stringify(s.board.MANA_INT + s.board.MANA_WIS)}: ${String(got)} of ${String(best)}`)
  }
  assert.ok(flips > 10, 'both attributes win somewhere')
  // Two lanes far apart can leave the third search a swap of two items short of the best; one lane never does.
  assert.ok(short <= 1, `${String(short)} of 120 a little short of the best`)
})

test('buffs on WIS turn the sheet to WIS, or leave an INT-only board to say INT gives nothing', () => {
  const rows = SLOTS.flatMap((s) => [row(`${s} int`, { INT: 10, AC: 1 }, { slots: [s] }), row(`${s} wis`, { WIS: 9, AC: 1 }, { slots: [s] })])
  const base = { rows, model: flatModel(DUAL), classes: DUAL }
  const names = (s: BisSheet): string => wornOf(s).flatMap((r) => r?.name.split(' ')[1] ?? []).sort().join(' ')
  const both = setup({ MANA_INT: 'S', MANA_WIS: 'S', AC: 'F' })
  const even = { ...base, setup: both, outside: { INT: 100, WIS: 100 } }
  assert.equal(assertHonest(buildBisSheet(even), even, 'even'), 'INT')
  const buffed = { ...even, outside: { INT: 100, WIS: 220 } }
  const sheet = buildBisSheet(buffed)
  assert.equal(assertHonest(sheet, buffed, 'buffed'), 'WIS')
  assert.match(names(sheet), /^(int )*wis wis wis wis$/, 'every slot that can hold WIS does')
  // Only the INT chip in a tier: INT is worn while it can be the higher, however the other items score.
  const intOnly = { ...even, setup: setup({ MANA_INT: 'S', AC: 'F' }), outside: { INT: 100, WIS: 120 } }
  assert.equal(assertHonest(buildBisSheet(intOnly), intOnly, 'INT in reach'), 'INT')
  const beyond = { ...intOnly, outside: { INT: 100, WIS: 400 } }
  const lost = buildBisSheet(beyond)
  assert.equal(assertHonest(lost, beyond, 'INT out of reach'), 'WIS')
  for (const c of lost.cells) for (const t of c.pick?.reasons ?? []) assert.ok(!t.chip.startsWith('MANA'), 'no reason credits INT')
  assert.deepEqual(manaBoardNote(beyond.setup.board, lost.mana)?.warn, true)
  assert.match(manaBoardNote(beyond.setup.board, lost.mana)?.text ?? '', /^Your WIS is higher \(4\d\d to 1\d\d\), so INT gives no mana\.$/)
})

const corpus = buildGearIndex(itemsJson as unknown as ItemDbFile).rows

test('over the item data: the attribute is the higher one on every board; classes that cast from one get no verdict', () => {
  const sheetOf = (classes: ClassAbbr[], lanes: Partial<Record<TierChip, Tier>> = {}, aims?: BisOptions['aims']): [BisSheet, BisOptions] => {
    const opts: BisOptions = { rows: corpus, setup: { board: { ...defaultBoard('classes', classes), ...lanes }, step: 4, split: false, caps: {} }, model: buildTierModel(corpus, classes, 55), classes, outside: ownAttributes('Iksar', classes, 7), aims }
    return [buildBisSheet(opts), opts]
  }
  for (const classes of [['SHM', 'WIZ', 'MNK'], ['PAL', 'SHD', 'WAR'], []] as ClassAbbr[][]) {
    for (const lanes of [{}, { MANA_INT: 'A', MANA_WIS: 'Off' }] as Partial<Record<TierChip, Tier>>[]) assertHonest(...sheetOf(classes, lanes), `${classes.join('/')} ${JSON.stringify(lanes)}`)
  }
  const [aimed, opts] = sheetOf(['SHM', 'WIZ', 'MNK'], {}, { targets: { INT: 280, WIS: 280 }, beside: ownAttributes('Iksar', ['SHM', 'WIZ', 'MNK'], 7) })
  assertHonest(aimed, opts, 'aiming')
  assert.deepEqual(aimed.aim?.map((r) => [r.stat, r.reached]).sort(), [['INT', true], ['WIS', true]], 'a target on either counts for its own sake')
  for (const classes of [['WAR', 'MNK', 'SHM'], ['WIZ'], ['WAR', 'ROG', 'MNK']] as ClassAbbr[][]) assert.equal(sheetOf(classes)[0].mana, undefined, classes.join('/'))
})

// ---- what is said, and the other readers ---------------------------------------------------------

test('the words say which one counts and why, and never credit the other', () => {
  assert.equal(higherText('INT', { INT: 430.4, WIS: 272 }), 'Your INT is higher (430 to 272), so WIS gives no mana.')
  assert.equal(higherText('INT', { INT: 323, WIS: 323 }), 'Your INT and WIS are both 323: only one gives mana.')
  const model = withMana(flatModel(DUAL), 'INT')
  const s = setup({ MANA_INT: 'S', MANA_WIS: 'S' })
  const item = row('Circlet', { MP: 100, INT: 4, WIS: 8 })
  assert.deepEqual(cellScore(item, 'HEAD', { otherHaste: 0 }, { setup: s, model, classes: DUAL }).terms.map((t) => termText(item, t)), ['Mana +145 (INT 4)'])
  assert.match(noManaText('MANA_WIS', model.conv) ?? '', /^Your INT is higher, so WIS gives no mana\. This counts an item's plain Mana only\.$/)
  assert.equal(noManaText('MANA_INT', model.conv), undefined)
  assert.match(chipHint('MANA_INT', model.conv, 60) ?? '', /11\.3 mana a point of INT .*Your INT is higher, so WIS gives no mana\./)
  assert.match(chipHint('MANA', model.conv, 60) ?? '', /^Includes INT 11\.3 mana a point .*so WIS gives no mana\./)
  const best = { stat: 'INT' as const, totals: { INT: 430, WIS: 272 } }
  const [r] = totalsRows({ MANA: 500 }, {}, s, { mana: { best, worn: { stat: 'WIS', totals: { INT: 200, WIS: 260 } } } })
  assert.deepEqual([r.label, r.labelNote], ['Mana (with INT)', 'Your INT is higher (430 to 272), so WIS gives no mana.'])
  assert.match(r.labelWhy ?? '', /In what you wear WIS is higher \(260\), so the Worn column counts WIS\./)
  assert.equal(manaRowName({ ...s.board, MANA_INT: 'Off' }, { best }).label, 'Mana (plain only)')
  assert.equal(manaBoardNote(s.board, best)?.warn, false)
  assert.equal(manaBoardNote(setup({}).board, best), undefined, 'no Mana stat in a tier: nothing to say')
  assert.equal(manaBoardNote(s.board, undefined), undefined)
})

test('Channeling, the targets board and the Zone loot overlay follow the higher one', () => {
  const s = setup({ SKILL_MOD: 'C', MANA_INT: 'A', MANA_WIS: 'S' })
  const part = (stat: ManaStat): string | undefined => {
    const model = withMana(flatModel(DUAL), stat)
    return skillModParts([{ skill: 'Channeling', percent: 5 }], { setup: s, units: model.units, conv: model.conv })[0]?.chip
  }
  assert.deepEqual([part('INT'), part('WIS')], ['MANA_INT', 'MANA_WIS'])
  const off = setup({ MANA_INT: 'S' })
  assert.equal(aimSetup(off, withMana(flatModel(DUAL), 'INT').conv), off, 'a chip these classes can use stays where the player put it')
  const stats = ['INT', 'WIS', 'MANA'].map((key) => ({ key, value: 5 }))
  const read = (classes: ClassAbbr[], higher?: ManaStat): string[] => tieredStats(stats, tierLens(s.board, classes, false, higher), 5).map((x) => `${x.key} ${x.tier}`)
  assert.deepEqual(read([...DUAL], 'INT'), ['MANA S', 'INT A'])
  assert.deepEqual(read([...DUAL]), ['WIS S', 'MANA S', 'INT A'], 'not known yet: each is listed, nothing is added')
  assert.deepEqual(read(['WIZ'], 'WIS'), ['MANA S', 'INT A'], 'a wizard casts from INT whatever the sheet said')
})
