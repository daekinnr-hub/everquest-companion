// THE WIKI'S MELEE MODEL (src/shared/planner/meleeModel.ts; owner 2026-12-12: "fix our calculation with
// the real facts ... based on what the wiki says"). Sources: eqlwiki "Skill Dual Wield" rev 171562 and
// "Game Mechanics" rev 178303 (repo cache), and the owner's Skills window at level 55 (WAR/MNK/SHM).
// The break-even table is the research note's (melee-facts, section 6).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'
import { buildBisSheet } from '../src/shared/planner/bisSheet'
import { uniformBoard } from '../src/shared/planner/tierChips'
import { buildTierModel, cellRatio, ratioWeight } from '../src/shared/planner/tierWeights'
import { doubleAttackSkill, dualWieldSkill, handsRatio, mainHandRatio, offHandWeight, tripleAttackSkill, weaponSkillGap, wikiDamageBonus, windowDamageBonus } from '../src/shared/planner/meleeModel'
import { gearEffectiveRatio } from '../src/shared/planner/gearScale'
import { chipHint, offHandText, termText, weaponSkillText } from '../src/renderer/src/features/gear/bisText'
import { loggedSkillsOf } from '../src/shared/skills'
import { conversionsFor } from '../src/shared/planner/tierWeights'

const near = (actual: number, expected: number, tol: number, msg?: string): void => assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ''} ${String(actual)} vs ${String(expected)}`)

test('damage bonus: the wiki working model, unrounded (Cursed Blade, Skycleaver)', () => {
  // Cursed Blade, 12/36 1H: 0.8 x max(50, 12) x 36/40 x 0.5 = 18.0 at level 50; at level 49 17.29,
  // the wiki's observed level-49 delay-36 value (17) and the corpus page's "Dmg Bon 17".
  near(wikiDamageBonus(50, 12, 36, '1h'), 18, 1e-9)
  near(wikiDamageBonus(49, 12, 36, '1h'), 17.287, 0.001)
  // Skycleaver, delay 35 2H: 1.1 x 50 x 35/40 x 0.5 = 24.06 at level 50 (the corpus's "Dmg Bon 24").
  near(wikiDamageBonus(50, 30, 35, '2h'), 24.06, 0.01)
  // Delay counts only to 50; a DMG above the level replaces it; nothing below level 28.
  assert.equal(wikiDamageBonus(50, 30, 70, '2h'), wikiDamageBonus(50, 30, 50, '2h'))
  assert.ok(wikiDamageBonus(50, 60, 40, '2h') > wikiDamageBonus(50, 40, 40, '2h'))
  assert.equal(wikiDamageBonus(27, 10, 30, '1h'), 0)
  assert.ok(wikiDamageBonus(28, 10, 30, '1h') > 0)
})

test('damage bonus: within a point of every Legends value the wiki lists, but the 70-delay one it flags itself', () => {
  const seen: [number, number, '1h' | '2h', number][] = [
    [49, 22, '1h', 10], [49, 23, '1h', 11], [49, 24, '1h', 12], [49, 30, '1h', 14], [49, 36, '1h', 17], [49, 40, '1h', 19],
    [49, 30, '2h', 19], [49, 42, '2h', 27], [49, 44, '2h', 29], [49, 58, '2h', 33],
    [32, 24, '1h', 5], [48, 24, '1h', 12], [50, 24, '1h', 13]
  ]
  for (const [level, delay, hand, observed] of seen) near(wikiDamageBonus(level, 10, delay, hand), observed, 1, `L${String(level)} d${String(delay)} ${hand}`)
})

// THE ITEM WINDOW'S BONUS FOR A PAGE THAT STATES NONE (owner, 2026-12-16), against his own windows at level 55 (/who, Dec 15).
test("the calculated damage bonus is the number the owner's own windows print", () => {
  const windows: [string, string, number, number, number][] = [
    // Two versions of one claw, a point of delay apart (2026-12-16).
    ['Claw of the Savage Spirit', 'Hand to Hand', 13, 22, 13],
    ['Claw of the Savage Spirit', 'Hand to Hand', 13, 21, 12],
    ["Wu's Fist of Mastery +11", 'Hand to Hand', 36, 22, 13],
    ['Rod of Annihilation +4', '1H Blunt', 84, 40, 36],
    ['Rod of Annihilation +10', '1H Blunt', 120, 40, 52],
    ['Rod of Annihilation +11', '1H Blunt', 138, 40, 60],
    ['Bo Staff of Trorsmang +3', '2H Blunt', 55, 35, 29],
    ['Bo Staff of Trorsmang +5', '2H Blunt', 63, 35, 33],
    ['Bo Staff of Trorsmang +11', '2H Blunt', 88, 35, 46],
    ['Bo Staff of Trorsmang +11 amplified', '2H Blunt', 96, 35, 50]
  ]
  for (const [name, skill, dmg, atkDelay, shown] of windows) assert.equal(windowDamageBonus({ skill, dmg, atkDelay }, 55), shown, name)
})

test('the calculated damage bonus says nothing it cannot know', () => {
  const blade = { skill: '1H Slashing', dmg: 12, atkDelay: 36 }
  assert.equal(windowDamageBonus(blade, 50), 18)
  assert.equal(windowDamageBonus({ ...blade, dmgBonus: 17 }, 50), null, "the page's own number stands")
  assert.equal(windowDamageBonus(blade, null), null, 'no level in the log')
  assert.equal(windowDamageBonus(blade, 27), null, 'below 28')
  for (const skill of ['Archery', 'Throwing', undefined]) assert.equal(windowDamageBonus({ ...blade, skill }, 50), null, String(skill))
  assert.equal(windowDamageBonus({ skill: '1H Slashing', dmg: 12 }, 50), null, 'no delay')
  assert.equal(windowDamageBonus({ skill: '1H Slashing', dmg: 4, atkDelay: 20 }, 50), 10, 'a whole number stays whole (0.8 x 50 x 0.5 x 0.5)')
})

test('the main-hand ratio adds bonus / (2 x delay); the page`s Dmg Bon is not read', () => {
  const r = mainHandRatio(11, 20, '1h', 50)
  assert.ok(r !== undefined)
  near(r.plain, 0.55, 1e-9)
  near(r.bonus, 0.25, 1e-9, 'delay cancels: 0.8 x 50^2 / 4000 / 2')
  near(gearEffectiveRatio({ DMG: 11, DELAY: 20, DMG_BONUS: 99 }, '1h', 50) ?? 0, 0.8, 1e-9)
  near(gearEffectiveRatio({ DMG: 11, DELAY: 20 }, null, 50) ?? 0, 0.55, 1e-9, 'no known hand, no bonus')
})

test('off hand weight per class, level and Ambidexterity', () => {
  const w = (classes: readonly ClassAbbr[], level: number, ambi = false): number => offHandWeight(classes, level, ambi).weight
  // Level 50, the wiki's caps: WAR 210, MNK 252; DA WAR 245 / MNK 250; TA 25 at 50.
  near(w(['WAR'], 50), 0.525 * (1.59 / (1.59 + 0.59 * (25 / 825))), 1e-6)
  near(w(['WAR'], 50), 0.519, 0.001)
  near(w(['MNK'], 50), 0.623, 0.001)
  near(w(['WAR'], 50, true), 0.685, 0.001, 'x 1.32')
  near(w(['MNK'], 50, true), 0.822, 0.001)
  assert.equal(dualWieldSkill('ROG', 20), 125, 'Rogue: 6 x level + 5 below the cap')
  assert.equal(dualWieldSkill('WAR', 20), 105)
  // A trio takes the best cap, never a sum; a class that does not dual wield is 0 (Berserker: not on the wiki's list).
  near(w(['WAR', 'MNK', 'SHM'], 50), w(['MNK', 'SHM'], 50), 0.01)
  assert.equal(w(['CLR', 'WIZ'], 50), 0)
  assert.equal(w(['BER'], 50), 0)
  // No class picked is unknown: a 210 cap stands in.
  assert.equal(offHandWeight([], 50).skill, 210)
  // Above 50 a lone Warrior keeps the wiki's 50 cap, labelled.
  assert.equal(offHandWeight(['WAR'], 53).source, 'unconfirmed')
  assert.equal(offHandWeight(['WAR'], 50).source, 'wiki')
  assert.match(offHandText(offHandWeight(['WAR'], 50)), /^Off hand counts 52%: dual wield 210\/400 at level 50 \(eqlwiki Skill Dual Wield\)/)
  assert.match(offHandText(offHandWeight(['CLR'], 50)), /counts nothing/)
})

test('level 55, the owner`s Skills window (WAR/MNK/SHM): Dual Wield 252, Double Attack 250, Triple Attack 175', () => {
  const trio: ClassAbbr[] = ['WAR', 'MNK', 'SHM']
  assert.equal(dualWieldSkill('MNK', 55), 252)
  assert.equal(doubleAttackSkill(trio, 55), 250)
  assert.equal(tripleAttackSkill(trio, 55), 175)
  const o = offHandWeight(trio, 55)
  assert.equal(o.source, 'measured')
  // 252/400 x (1 + 0.61) / (1 + 0.61 + 0.61 x 175/975)
  near(o.weight, 0.63 * (1.61 / (1.61 + 0.61 * (175 / 975))), 1e-9)
  near(o.weight, 0.590, 0.001)
  assert.match(offHandText(o), /dual wield 252\/400 at level 55 \(measured in game at level 55\)/)
})

/** The two-hander ratio (DMG/delay) at `delay2` whose effective ratio equals the pair's: bisection on the wiki model. */
function breakEven(mainEff: number, offPart: number, level: number, delay2: number): number {
  const eff2 = (r: number): number => gearEffectiveRatio({ DMG: r * delay2, DELAY: delay2 }, '2h', level) ?? 0
  let lo = 0
  let hi = 5
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (eff2(mid) < mainEff + offPart) lo = mid
    else hi = mid
  }
  return lo
}

test('break-even two-hander against a 0.55 / 0.55 pair (melee-facts section 6)', () => {
  const pair = (classes: ClassAbbr[], ambi = false): number => {
    const main = gearEffectiveRatio({ DMG: 11, DELAY: 20 }, '1h', 50) ?? 0
    return breakEven(main, offHandWeight(classes, 50, ambi).weight * 0.55, 50, 40)
  }
  near(pair(['WAR']), 0.74, 0.01, 'WAR 50')
  near(pair(['MNK']), 0.80, 0.01, 'MNK 50')
  near(pair(['WAR'], true), 0.83, 0.01, 'WAR 50 with Ambidexterity')
  // The old planner summed both hands in full with no bonus: a 2H needed 1.10.
})

test('the owner`s pair, Wu`s Fist of Mastery +10 (32/22) twice, level 55 trio: break-even two-hander ~2.0', () => {
  const main = gearEffectiveRatio({ DMG: 32, DELAY: 22 }, '1h', 55) ?? 0
  near(main, 32 / 22 + (0.8 * 55 * (22 / 40) * 0.55) / 44, 1e-9, 'bonus 13.3 over 2 x 22')
  const off = offHandWeight(['WAR', 'MNK', 'SHM'], 55).weight * (32 / 22)
  near(breakEven(main, off, 55, 40), 2.008, 0.005, 'delay 40')
  near(breakEven(main, off, 55, 35), 2.068, 0.005, 'delay 35')
  near(breakEven(main, off, 55, 45), 1.951, 0.005, 'delay 45')
})

function weapon(name: string, skill: string, [dmg, delay]: [number, number], slots: GearRow['slots']): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots, skill, classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: { DMG: dmg, DELAY: delay }, effects: [] }
}

test('Best in slot: a 0.80 two-hander now beats a 0.55 / 0.55 pair for a level-50 warrior (it lost on the old sum)', () => {
  const pairBlade = weapon('Pair Blade', '1H Slashing', [11, 20], ['PRIMARY', 'SECONDARY'])
  const great = weapon('Great Axe', '2H Slashing', [32, 40], ['PRIMARY'])
  const weak = weapon('Weak Axe', '2H Slashing', [28, 40], ['PRIMARY'])
  const setup = { board: { ...uniformBoard('Off'), RATIO_1H: 'S' as const, RATIO_2H: 'S' as const }, step: 4 as const, split: false, caps: {} }
  const classes: ClassAbbr[] = ['WAR']
  const pick = (rows: GearRow[]): { primary?: string; secondary?: string; closed: boolean } => {
    const model = buildTierModel(rows, classes, 50)
    // two Pair Blades held: an item not held is placed once (bisSheet.copiesOf, owner 2026-12-17)
    const s = buildBisSheet({ rows, setup, model, classes, held: new Map([['pair blade', 2]]) })
    const sec = s.cells.find((c) => c.cell === 'SECONDARY')
    return { primary: s.cells.find((c) => c.cell === 'PRIMARY')?.pick?.row.name, secondary: sec?.pick?.row.name, closed: sec?.closedByTwoHander === true }
  }
  assert.ok(0.55 + 0.55 > 32 / 40, 'the old plain sum: the pair won 1.10 to 0.80')
  assert.deepEqual(pick([pairBlade, great]), { primary: 'Great Axe', secondary: undefined, closed: true })
  // 0.70 is under the ~0.74 break-even: the pair keeps both hands.
  assert.deepEqual(pick([pairBlade, weak]), { primary: 'Pair Blade', secondary: 'Pair Blade', closed: false })
})

test('Best in slot: the stronger one-hander goes in the main hand, the off hand counts by its weight', () => {
  const fast = weapon('Fast Blade', '1H Slashing', [12, 20], ['PRIMARY', 'SECONDARY'])
  const slow = weapon('Slow Blade', '1H Slashing', [9, 20], ['PRIMARY', 'SECONDARY'])
  const rows = [fast, slow].map((r) => ({ ...r, flags: ['Lore Item'] }))
  const classes: ClassAbbr[] = ['WAR']
  const model = buildTierModel(rows, classes, 50)
  const setup = { board: { ...uniformBoard('Off'), RATIO_1H: 'S' as const }, step: 4 as const, split: false, caps: {} }
  const s = buildBisSheet({ rows, setup, model, classes })
  assert.equal(s.cells.find((c) => c.cell === 'PRIMARY')?.pick?.row.name, 'Fast Blade')
  assert.equal(s.cells.find((c) => c.cell === 'SECONDARY')?.pick?.row.name, 'Slow Blade')
  const off = cellRatio(rows[1], 'RATIO_1H', { model, slot: 'SECONDARY', classes })
  assert.ok(off !== undefined)
  assert.equal(off.bonus, 0, 'the off hand gets no damage bonus')
  near(off.value, 0.45 * ratioWeight('RATIO_1H', 'SECONDARY', classes, model.melee), 1e-9)
  near(ratioWeight('RATIO_1H', 'SECONDARY', classes, model.melee), 0.519, 0.001)
  assert.equal(ratioWeight('RATIO_1H', 'PRIMARY', classes, model.melee), 1)
  assert.equal(ratioWeight('RATIO_1H', 'SECONDARY', ['CLR'], model.melee), 0)
})

test('the why line and the board hint say it plainly', () => {
  const stats = { DMG: 11, DELAY: 20 }
  assert.equal(termText({ stats }, { chip: 'RATIO_1H', value: 0.8, ratio: { plain: 0.55, bonus: 0.25, weight: 1, value: 0.8 } }), '1H ratio 0.80 (0.55 + 0.25 damage bonus)')
  assert.equal(termText({ stats }, { chip: 'RATIO_1H', value: 0.2855, ratio: { plain: 0.55, bonus: 0, weight: 0.519, value: 0.2855 } }), '1H ratio 0.29 (0.55 x 52% off hand)')
  const hint = chipHint('RATIO_1H', conversionsFor(['WAR'], 50), 50, offHandWeight(['WAR'], 50)) ?? ''
  assert.match(hint, /\+0\.25 to a 1H ratio, \+0\.34 to a 2H/)
  assert.match(hint, /Off hand counts 52%/)
  assert.match(chipHint('DMG_BONUS', conversionsFor(['WAR'], 50), 50) ?? '', /^Not scored/)
})

test('Best in slot: twelve better-ratio two-handers do not crowd the pair out of the search (the one-hander variant keeps a main hand)', () => {
  const pairBlade = weapon('Pair Blade', '1H Slashing', [20, 20], ['PRIMARY', 'SECONDARY'])
  const greats = Array.from({ length: 13 }, (_, i) => ({ ...weapon(`Great ${String(i)}`, '2H Slashing', [41 + i * 0.1, 40], ['PRIMARY']), flags: ['Lore Item'] }))
  const rows = [pairBlade, ...greats]
  const classes: ClassAbbr[] = ['WAR']
  const setup = { board: { ...uniformBoard('Off'), RATIO_1H: 'S' as const, RATIO_2H: 'S' as const }, step: 4 as const, split: false, caps: {} }
  const s = buildBisSheet({ rows, setup, model: buildTierModel(rows, classes, 50), classes, held: new Map([['pair blade', 2]]) })
  // 1H 1.00 + 0.25 bonus + 0.52 x 1.00 off hand = 1.77 against a two-hander's ~1.37.
  assert.equal(s.cells.find((c) => c.cell === 'PRIMARY')?.pick?.row.name, 'Pair Blade')
  assert.equal(s.cells.find((c) => c.cell === 'SECONDARY')?.pick?.row.name, 'Pair Blade')
})

test('the character`s logged skills (largest stated) beat the cap tables; a skill the log never stated falls back', () => {
  const trio: ClassAbbr[] = ['WAR', 'MNK', 'SHM']
  const logged = loggedSkillsOf([
    { skill: 'Dual Wield', value: 230, best: 240, lastTs: 1, sessionUps: 0 },
    { skill: 'Double Attack', value: 200, lastTs: 1, sessionUps: 0, firstValue: 210 }
  ])
  assert.deepEqual(logged, { 'dual wield': 240, 'double attack': 210 })
  const o = offHandWeight(trio, 55, false, logged)
  assert.equal(o.skill, 240, 'the largest the log stated, not the newest')
  assert.equal(o.source, 'log')
  assert.ok(o.attacksFromLog)
  // DA 210 from the log, TA 175 from the measured level-55 table (the log never stated it).
  const pDA = (55 + 210) / 500
  const pTA = 175 / 975
  near(o.weight, (240 / 400) * ((1 + pDA) / (1 + pDA + pDA * pTA)), 1e-9)
  assert.match(offHandText(o), /Dual Wield 240 from your log/)
  // Nothing logged: the tables, exactly as before.
  assert.deepEqual(offHandWeight(trio, 55, false, {}), offHandWeight(trio, 55))
  assert.equal(offHandWeight(trio, 55, false, {}).source, 'measured')
  // A trio with no dual wield class ignores a logged Dual Wield.
  assert.equal(offHandWeight(['CLR'], 50, false, { 'dual wield': 200 }).weight, 0)
  // Through the tier model: the off hand's weight follows the log.
  const model = buildTierModel([], trio, 55, { skills: logged })
  near(ratioWeight('RATIO_1H', 'SECONDARY', trio, model.melee), o.weight, 1e-12)
})

test('untrained weapon skill: a warning for 2H Blunt 10 beside Hand to Hand 285, none for Hand to Hand, none when unknown', () => {
  const logged = loggedSkillsOf([
    { skill: 'Hand to Hand', value: 285, lastTs: 1, sessionUps: 0 },
    { skill: '2H Blunt', value: 10, lastTs: 1, sessionUps: 0 },
    { skill: '1H Slashing', value: 250, lastTs: 1, sessionUps: 0 }
  ])
  const gap = weaponSkillGap('2H Blunt', logged)
  assert.deepEqual(gap, { skill: '2H Blunt', value: 10, best: 285 })
  assert.equal(weaponSkillText(gap!), 'Your 2H Blunt is 10 (your best weapon skill is 285): you would miss a lot until you train it. Not counted in the score.')
  assert.equal(weaponSkillGap('Hand to Hand', logged), undefined)
  assert.equal(weaponSkillGap('1H Slashing', logged), undefined, '250 is over half of 285')
  assert.equal(weaponSkillGap('2H Slashing', logged), undefined, 'never stated: unknown, not untrained')
  assert.equal(weaponSkillGap('2H Blunt', undefined), undefined)
  // The score is not changed by it: the model with and without the skills scores a 2H the same in Primary.
  const maul = weapon('Blackstone Maul', '2H Blunt', [60, 40], ['PRIMARY'])
  const withSkills = buildTierModel([maul], ['WAR'], 50, { skills: logged })
  const without = buildTierModel([maul], ['WAR'], 50)
  assert.equal(cellRatio(maul, 'RATIO_2H', { model: withSkills, slot: 'PRIMARY', classes: ['WAR'] })?.value, cellRatio(maul, 'RATIO_2H', { model: without, slot: 'PRIMARY', classes: ['WAR'] })?.value)
})

test('both hands in the main hand`s units: the owner`s Wu`s Fists (36/22 main, 33/22 off) against Bo Staff of Trorsmang +11 (88/35), monk at 55', () => {
  const w = offHandWeight(['WAR', 'MNK', 'SHM'], 55).weight
  near(w, 0.63 * 0.9363, 0.001, '252/400 x the round factor')
  const pair = handsRatio({ main: { dmg: 36, delay: 22 }, off: { dmg: 33, delay: 22 } }, '1h', 55, w)
  near(pair.main, 36 / 22, 1e-9)
  near(pair.bonus, 13.31 / 44, 1e-9, 'the main hand`s bonus')
  near(pair.offPlain, 1.5, 1e-9)
  near(pair.off, 1.5 * w, 1e-9, 'the off hand gets no bonus, only its weight')
  near(pair.total, 2.824, 0.001)
  const staff = handsRatio({ main: { dmg: 88, delay: 35 } }, '2h', 55)
  near(staff.total, 88 / 35 + 46.585 / 70, 1e-9)
  near(staff.total, 3.180, 0.001)
  // The pair's break-even two-hander at delay 35 is ~2.07 plain (the test above, at +10): 2.51 clears it.
  assert.ok(staff.total > pair.total)
  // No dual wield (weight 0) or nothing in the off hand: the main hand alone.
  assert.equal(handsRatio({ main: { dmg: 36, delay: 22 }, off: { dmg: 33, delay: 22 } }, '1h', 55, 0).total, handsRatio({ main: { dmg: 36, delay: 22 } }, '1h', 55, w).total)
  assert.equal(handsRatio({}, '1h', 55, w).total, 0)
})
