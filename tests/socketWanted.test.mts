// WANTED FOCUS FAMILIES in the board plan (2026-12-17, a player relayed by the owner: "I would like
// these X different focus effects, take a look at what I have available, and tell me what to equip
// where"; the owner: "take your best guess"). socketOptimize.planBoardFor seats the wanted families
// first in the player's order; socketWanted names what became of each; socketPlanSteps lists the
// plan as steps. Pinned: wanted first, order respected, a contest the list decided is settled, an
// unowned family says so, wanting costs no other family a seat, an empty list is today's plan.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import type { OwnedExaltation } from '../src/shared/characterSheet'
import { planBoard, planBoardFor } from '../src/renderer/src/features/character/socketOptimize'
import { focusFamilies, planSteps } from '../src/renderer/src/features/character/socketPlanSteps'
import { parseWanted } from '../src/renderer/src/features/character/exaltPrefs'
import type { SocketHostCell } from '../src/renderer/src/features/character/socketRecommend'
import type { Loadout } from '../src/renderer/src/features/character/exaltationAudit'

/** No class filter and no deity stated - the pre-R2-fourth-condition loadout, and the one most
 *  of these fixtures want: every gate below open so the rule under test is the only one acting. */
const NOBODY: Loadout = { classes: [], deity: null }

/** The identity half of a row, bundled so the builder stays inside the tree's four-parameter bar. */
interface RowSpec {
  key: string
  name: string
  effects: GearRow['effects']
  slots: GearRow['slots']
  classes?: GearRow['classes']
}

function row({ key, name, effects, slots, classes = [] }: RowSpec): GearRow {
  return {
    key,
    name,
    searchKey: name.toLowerCase(),
    slots,
    classes,
    races: ['ALL'],
    flags: [],
    quest: false,
    playerCrafted: false,
    stats: {},
    effects
  }
}

/** One seat's facts, bundled for `RowSpec`'s reason. */
interface SeatSpec {
  cellId: string
  type: string
  slot: SocketHostCell['slot']
  currentName?: string | null
  item?: string
}

function seat({ cellId, type, slot, currentName = null, item = 'Host' }: SeatSpec): SocketHostCell {
  return {
    cellId,
    cellLabel: cellId,
    item,
    type,
    slot,
    itemKey: item.toLowerCase(),
    currentKey: currentName === null ? null : currentName.toLowerCase(),
    currentName
  }
}

function exaltation(name: string, where = 'Bank 1', socketed = false): OwnedExaltation {
  return { name, key: name.toLowerCase(), where, socketed }
}

const worn = (name: string, eff: string): GearRow['effects'] => [{ name: eff, kind: 'worn' }]


const BA = row({ key: 'ba gem', name: 'BA Gem', effects: worn('BA Gem', 'Burning Affliction III'), slots: ['WAIST'] })
const SH = row({ key: 'sh gem', name: 'SH Gem', effects: worn('SH Gem', 'Summoning Haste III'), slots: ['WAIST'] })
const WAIST = (currentName: string | null = null): SocketHostCell => seat({ cellId: 'waist', type: 'Worn', slot: 'WAIST', currentName, item: 'Belt' })

test('an empty wanted list is today\'s plan exactly', () => {
  const owned = [exaltation('BA Gem'), exaltation('SH Gem')]
  const today = planBoard(owned, [BA, SH], NOBODY, [WAIST()])
  assert.deepEqual(planBoardFor({ owned, rows: [BA, SH], loadout: NOBODY, sockets: [WAIST()], wanted: [] }), today)
  assert.deepEqual(today.wanted, [])
  // ...and wanting a family nobody owns moves nothing either.
  const unowned = planBoardFor({ owned, rows: [BA, SH], loadout: NOBODY, sockets: [WAIST()], wanted: ['mana preservation'] })
  assert.deepEqual(unowned.placements, today.placements)
  assert.deepEqual(unowned.wanted, [{ family: 'mana preservation', status: 'none' }])
})

test('a wanted family takes the contested seat, and the loser is settled, not "your call"', () => {
  for (const [want, winner, loser] of [['summoning haste', 'SH Gem', 'BA Gem'], ['burning affliction', 'BA Gem', 'SH Gem']]) {
    const plan = planBoardFor({ owned: [exaltation('BA Gem'), exaltation('SH Gem')], rows: [BA, SH], loadout: NOBODY, sockets: [WAIST()], wanted: [want] })
    assert.deepEqual(plan.placements.map((p) => p.exaltationName), [winner], `wanting ${want}`)
    assert.equal(plan.contested.length, 1)
    assert.equal(plan.contested[0].exaltationName, loser)
    assert.equal(plan.contested[0].settled, true, 'the wanted list decided it')
    assert.equal(plan.wanted[0].status, 'seated')
  }
})

test('the player\'s order is respected: the second wanted family is benched by the first, and that is not settled', () => {
  const plan = planBoardFor({
    owned: [exaltation('BA Gem'), exaltation('SH Gem')],
    rows: [BA, SH],
    loadout: NOBODY,
    sockets: [WAIST()],
    wanted: ['Summoning Haste', 'burning affliction']
  })
  assert.deepEqual(plan.wanted.map((w) => [w.family, w.status]), [['summoning haste', 'seated'], ['burning affliction', 'benched']])
  assert.equal(plan.contested[0].settled, false, 'two wanted families in one seat is still the player\'s call')
})

test('wanting costs no other family a seat: the reseat still seats both', () => {
  const rows = [
    row({ key: 'flexible', name: 'Flexible', effects: worn('Flexible', 'Effect A III'), slots: ['WAIST', 'WRIST'] }),
    row({ key: 'rigid', name: 'Rigid', effects: worn('Rigid', 'Effect B III'), slots: ['WAIST'] })
  ]
  const sockets = [seat({ cellId: 'waist', type: 'Worn', slot: 'WAIST' }), seat({ cellId: 'wrist1', type: 'Worn', slot: 'WRIST' })]
  const plan = planBoardFor({ owned: [exaltation('Flexible'), exaltation('Rigid')], rows, loadout: NOBODY, sockets, wanted: ['effect a'] })
  assert.equal(plan.placements.length, 2)
  assert.equal(new Map(plan.placements.map((p) => [p.exaltationName, p.cellLabel])).get('Rigid'), 'waist')
})

test('a socketed exaltation nobody picked stays unless a wanted family needs its seat', () => {
  const owned = [exaltation('BA Gem', 'equipped', true), exaltation('SH Gem', 'your bags')]
  const kept = planBoardFor({ owned, rows: [BA, SH], loadout: NOBODY, sockets: [WAIST('BA Gem')], wanted: [] })
  assert.equal(kept.moves.length, 0, 'the incumbent stays on a tie')
  const plan = planBoardFor({ owned, rows: [BA, SH], loadout: NOBODY, sockets: [WAIST('BA Gem')], wanted: ['summoning haste'] })
  assert.deepEqual(plan.moves.map((m) => [m.exaltationName, m.replacesName]), [['SH Gem', 'BA Gem']])
  // The steps: put the wanted exaltation in, from where it is, replacing the incumbent.
  const steps = planSteps(plan, [WAIST('BA Gem')], owned)
  assert.deepEqual(steps, [
    { kind: 'put', wanted: 1, exaltationName: 'SH Gem', effect: 'Summoning Haste III', from: 'your bags', item: 'Belt', cellLabel: 'waist', type: 'Worn', replaces: 'BA Gem' }
  ])
})

test('the steps: a wanted exaltation already in place is a keep, an unowned family a missing line, an unusable one says why', () => {
  const MNK = row({ key: 'mp gem', name: 'MP Gem', effects: worn('MP Gem', 'Mana Preservation II'), slots: ['WAIST'], classes: ['MNK'] })
  const who: Loadout = { classes: ['WAR'], deity: null }
  const owned = [exaltation('BA Gem', 'equipped', true), exaltation('MP Gem')]
  const sockets = [WAIST('BA Gem')]
  const plan = planBoardFor({ owned, rows: [BA, MNK], loadout: who, sockets, wanted: ['burning affliction', 'improved healing', 'mana preservation'] })
  const steps = planSteps(plan, sockets, owned)
  assert.deepEqual(steps.map((s) => s.kind), ['keep', 'wantedMissing', 'wantedMissing'])
  assert.deepEqual(steps.slice(1).map((s) => (s.kind === 'wantedMissing' ? [s.wanted, s.status] : null)), [[2, 'none'], [3, 'unusable']])
})

test('the stored list degrades to empty, and the picker offers each focus family once, best rank\'s summary', () => {
  assert.deepEqual(parseWanted(null), [])
  assert.deepEqual(parseWanted('{bad'), [])
  assert.deepEqual(parseWanted('[" Burning Affliction ", 3, "", "burning affliction", "Mana Preservation"]'), ['burning affliction', 'mana preservation'])
  const fam = focusFamilies([
    { effects: [{ socket: 'focus', family: 'Burning Affliction', familyTier: 2, spellDoes: 'Spell damage +20%, DoTs only (24s+), spells to L44' }] },
    { effects: [{ socket: 'focus', family: 'Burning Affliction', familyTier: 3, spellDoes: 'Spell damage +20%, DoTs only (24s+), spells to L60' }, { socket: 'proc', family: 'X' }] }
  ])
  assert.deepEqual(fam, [{ key: 'burning affliction', name: 'Burning Affliction', does: 'Spell damage +20%, DoTs only (24s+)' }])
})
