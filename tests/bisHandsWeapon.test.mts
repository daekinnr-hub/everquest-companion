// The weapon worn in Hands in the Best in slot sheet and its worn compare (src/shared/planner/bisHandsWeapon.ts,
// bisUpgrade.ts; Malkil, 2026-12-18: "if a Primary or Secondary slot is left empty, the character will use the Skill,
// Damage, Delay, and Ratio from the Celestial Fists in the empty slot(s)"). On synthetic rows: a hand is left empty
// when the fists outrank every weapon there, a better weapon is kept, the off hand beside a one-hander, a tie keeps the
// weapon, a HANDS lock to another item turns it off (one to the fists keeps the swing), and a weapon is weighed against
// the fists a bare hand swings.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'
import { buildBisSheet, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import { wornUpgrade } from '../src/shared/planner/bisUpgrade'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['FINGER'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

function setup(lanes: Partial<Record<TierChip, Tier>>): TierSetup {
  return { board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {} }
}

function flatModel(classes: readonly ClassAbbr[]): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, melee: { level: 60, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

const MONK: ClassAbbr[] = ['MNK']
const opts = (rows: GearRow[], extra: Partial<BisOptions> = {}): BisOptions => ({ rows, setup: setup({ RATIO_1H: 'S', RATIO_2H: 'S', STR: 'C' }), model: flatModel(MONK), classes: MONK, held: new Map(rows.map((r) => [r.key, 2])), ...extra })
const cellOf = (s: BisSheet, cell: PlanSlotId) => s.cells.find((c) => c.cell === cell)
const pickOf = (s: BisSheet, cell: PlanSlotId): string | undefined => cellOf(s, cell)?.pick?.row.name

const FISTS = row('Celestial Fists', { slots: ['HANDS'], skill: 'Hand to Hand', stats: { DMG: 22, DELAY: 26, STR: 20 }, flags: ['Lore Equipped'] })
const GLOVES = row('Gloves', { slots: ['HANDS'], stats: { STR: 25 } })
const weak = (name: string): GearRow => row(name, { slots: ['PRIMARY', 'SECONDARY'], skill: 'Hand to Hand', stats: { DMG: 10, DELAY: 26 } })
const STRONG = row('Strong Fist', { slots: ['PRIMARY', 'SECONDARY'], skill: 'Hand to Hand', stats: { DMG: 40, DELAY: 20 }, flags: ['Lore Equipped'] })

test('both hands left empty when the fists in Hands outrank every weapon there, and the cards say so', () => {
  const s = buildBisSheet(opts([FISTS, GLOVES, weak('Weak Fist')]))
  assert.equal(pickOf(s, 'HANDS'), 'Celestial Fists', 'Hands holds the fists over the higher-STR gloves')
  assert.equal(pickOf(s, 'PRIMARY'), undefined)
  assert.equal(pickOf(s, 'SECONDARY'), undefined)
  assert.equal(cellOf(s, 'PRIMARY')?.swingsFromHands, 'Celestial Fists (Hands)')
  assert.equal(cellOf(s, 'SECONDARY')?.swingsFromHands, 'Celestial Fists (Hands)')
  assert.ok(cellOf(s, 'PRIMARY')?.runnersUp.every((r) => !r.row.key.includes('#hand-swing')), 'the swing is never a runner-up')
})

test('a better weapon is kept in the main hand; the empty off hand beside it swings the fists', () => {
  const s = buildBisSheet(opts([FISTS, GLOVES, STRONG, weak('Weak Fist')]))
  assert.equal(pickOf(s, 'PRIMARY'), 'Strong Fist')
  assert.equal(pickOf(s, 'SECONDARY'), undefined)
  assert.equal(cellOf(s, 'SECONDARY')?.swingsFromHands, 'Celestial Fists (Hands)')
  assert.equal(cellOf(s, 'PRIMARY')?.swingsFromHands, undefined)
  assert.equal(pickOf(s, 'HANDS'), 'Celestial Fists')
})

test('without a Hands weapon nothing changes: the weak weapons fill the hands, the gloves Hands', () => {
  const s = buildBisSheet(opts([GLOVES, weak('Weak Fist')]))
  assert.equal(pickOf(s, 'PRIMARY'), 'Weak Fist')
  assert.equal(pickOf(s, 'SECONDARY'), 'Weak Fist')
  assert.equal(pickOf(s, 'HANDS'), 'Gloves')
  assert.ok(s.cells.every((c) => c.swingsFromHands === undefined))
})

test('a tie keeps the weapon, and a HANDS locked to the gloves turns the fists off', () => {
  const twin = row('Twin Fist', { slots: ['PRIMARY', 'SECONDARY'], skill: 'Hand to Hand', stats: { DMG: 22, DELAY: 26 } })
  const tie = buildBisSheet(opts([FISTS, twin]))
  assert.equal(pickOf(tie, 'PRIMARY'), 'Twin Fist')
  const locked = buildBisSheet(opts([FISTS, GLOVES, weak('Weak Fist')], { locked: { HANDS: 'gloves' } }))
  assert.equal(pickOf(locked, 'HANDS'), 'Gloves')
  assert.equal(pickOf(locked, 'PRIMARY'), 'Weak Fist')
  assert.ok(locked.cells.every((c) => c.swingsFromHands === undefined))
})

test('HANDS locked to the fists themselves still lets an empty hand swing them (no weaker weapon forced in)', () => {
  const s = buildBisSheet(opts([FISTS, GLOVES, weak('Weak Fist')], { locked: { HANDS: 'celestial fists' } }))
  assert.equal(pickOf(s, 'HANDS'), 'Celestial Fists')
  assert.equal(pickOf(s, 'PRIMARY'), undefined)
  assert.equal(pickOf(s, 'SECONDARY'), undefined)
  assert.equal(cellOf(s, 'PRIMARY')?.swingsFromHands, 'Celestial Fists (Hands)')
  assert.equal(cellOf(s, 'HANDS')?.locked, true)
  // A stronger weapon still wins its hand under the lock.
  const strong = buildBisSheet(opts([FISTS, GLOVES, STRONG, weak('Weak Fist')], { locked: { HANDS: 'celestial fists' } }))
  assert.equal(pickOf(strong, 'PRIMARY'), 'Strong Fist')
  assert.equal(cellOf(strong, 'SECONDARY')?.swingsFromHands, 'Celestial Fists (Hands)')
})

test('THE WORN COMPARE: a weapon for a bare hand is weighed against the fists worn in Hands', () => {
  const o = opts([FISTS, GLOVES, STRONG, weak('Weak Fist')])
  const s = buildBisSheet(o)
  const worn = new Map<PlanSlotId, GearRow>([['HANDS', FISTS]])
  const ask = { cells: s.cells, wornIn: (c: PlanSlotId) => worn.get(c), opts: o }
  assert.equal(wornUpgrade(weak('Weak Fist'), ask), undefined, 'a lower ratio than the fists is no upgrade in a hand they swing in')
  const up = wornUpgrade(STRONG, ask)
  assert.equal(up?.worn, 'Celestial Fists (Hands)')
  // With gloves in Hands the bare hand is nothing, and the weak fist is an upgrade there.
  const gloved = { ...ask, wornIn: (c: PlanSlotId) => (c === 'HANDS' ? GLOVES : undefined) }
  assert.equal(wornUpgrade(weak('Weak Fist'), gloved)?.worn, undefined)
  assert.ok(wornUpgrade(weak('Weak Fist'), gloved) !== undefined)
})

test('THE MIRROR: gloves in place of the worn fists take their swing out of the bare hands, so they are no upgrade there', () => {
  const o = opts([FISTS, GLOVES, STRONG, weak('Weak Fist')])
  const s = buildBisSheet(o)
  const bare = { cells: s.cells, wornIn: (c: PlanSlotId) => (c === 'HANDS' ? FISTS : undefined), opts: o }
  assert.equal(wornUpgrade(GLOVES, bare), undefined, 'more STR does not pay for both hands losing their weapon')
  // Both hands hold a weapon: the fists swing nowhere, and the gloves' STR is a plain upgrade.
  const full = new Map<PlanSlotId, GearRow>([['HANDS', FISTS], ['PRIMARY', STRONG], ['SECONDARY', weak('Weak Fist')]])
  const held = { ...bare, wornIn: (c: PlanSlotId) => full.get(c) }
  assert.equal(wornUpgrade(GLOVES, held)?.cell, 'HANDS')
  assert.equal(wornUpgrade(GLOVES, held)?.worn, 'Celestial Fists')
})
