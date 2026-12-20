// THE HASTE YOU WEAR (fork ruling, kaltinril 2026-08-25: haste should only be EQUIPPED items).
//
// `equippedHaste` (src/renderer/src/features/gear/gearOwnership.ts) is what feeds the Gear tab's
// worn-haste ceiling: the best haste stated by a row whose dump place is EQUIPPED, read at that
// copy's ` +N`. Bank and bag copies count for nothing, a worn item stating no haste counts for
// nothing, and a name the corpus does not know counts for nothing (law 1: the wiki did not say).
//
// This suite used to live in tests/gearOwnership.test.mts, which main retired with the TypeScript
// fold (JOS-499); the ownership join itself survived, so its haste read keeps its pin here.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { OwnershipEntry, OwnershipRow } from '../src/shared/planner/ownership'
import type { GearRow } from '../src/shared/planner/gear'
import { equippedHaste, gearOwnershipMap } from '../src/renderer/src/features/gear/gearOwnership'
import { ownedKeysOf, ownedSide } from '../src/renderer/src/features/plan/planOwned'
import { scaleGearStat } from '../src/shared/planner/gearScale'
import { upgradeStateForTier } from '../src/shared/itemUpgrade'

/** One ownership row, with only the fields the join reads spelled out. */
function row(over: Partial<OwnershipRow> & Pick<OwnershipRow, 'key' | 'place'>): OwnershipRow {
  return {
    name: over.key,
    rawName: over.key,
    location: '',
    count: 1,
    section: 'Location',
    exaltation: false,
    containment: 'top',
    itemId: 0,
    line: 1,
    ...over
  }
}

/** A gear candidate row — only `key` and `name` matter to a join keyed on `key`. */
function gear(key: string): GearRow {
  return {
    key,
    name: key,
    searchKey: key,
    slots: [],
    classes: [],
    races: ['ALL'],
    flags: [],
    quest: false,
    playerCrafted: false,
    stats: {},
    effects: []
  }
}

const CLOAK = 'cloak of flames'

test('equippedHaste is the best haste on an EQUIPPED row, scaled to its +N - bank and bag haste count for nothing', () => {
  const SWORD = 'swiftblade'
  const GLOVE = 'quick gloves'
  const byKey = new Map<string, GearRow>([
    [SWORD, { ...gear(SWORD), stats: { HASTE: 36 } }],
    [GLOVE, { ...gear(GLOVE), stats: { HASTE: 21 } }],
    [CLOAK, { ...gear(CLOAK), stats: { AC: 10 } }]
  ])
  const entries = (rows: OwnershipRow[]): OwnershipEntry[] => {
    const out = new Map<string, OwnershipRow[]>()
    for (const r of rows) out.set(r.key, [...(out.get(r.key) ?? []), r])
    return [...out]
  }
  // Nothing worn - a 36% sword in the BANK is worn by nobody.
  assert.equal(equippedHaste([], byKey), 0)
  assert.equal(equippedHaste(entries([row({ key: SWORD, place: 'bank' })]), byKey), 0, 'bank haste is not worn')
  assert.equal(equippedHaste(entries([row({ key: SWORD, place: 'inventory' })]), byKey), 0, 'bag haste is not worn')
  // Worn: the stated number, and the BEST of several.
  assert.equal(equippedHaste(entries([row({ key: GLOVE, place: 'equipped' })]), byKey), 21)
  assert.equal(
    equippedHaste(entries([row({ key: GLOVE, place: 'equipped' }), row({ key: SWORD, place: 'equipped' })]), byKey),
    36,
    'two worn haste items: the best one is the one that applies (worn haste does not stack)'
  )
  // A worn ` +N` reads at its tier (the flat rule, the compare card's own floor), never at base.
  const plussed = equippedHaste(entries([row({ key: SWORD, place: 'equipped', tier: 3 })]), byKey)
  assert.equal(plussed, scaleGearStat('HASTE', 36, upgradeStateForTier(3)))
  assert.ok(plussed > 36)
  // A worn item stating no haste, or one the corpus does not know, contributes nothing (law 1).
  assert.equal(equippedHaste(entries([row({ key: CLOAK, place: 'equipped' })]), byKey), 0)
  assert.equal(equippedHaste(entries([row({ key: 'unknown thing', place: 'equipped' })]), byKey), 0)
})

test('a worn +11 whose Amplification slot holds an exaltation reads its amplified haste (Belt of the Four Winds, 2026-12-18: 52% empty, 57% amplified)', () => {
  const BELT = 'belt of the four winds'
  const byKey = new Map<string, GearRow>([[BELT, { ...gear(BELT), stats: { HASTE: 41 } }]])
  const worn = row({ key: BELT, place: 'equipped', location: 'Waist', tier: 11, line: 10 })
  // The dump's `Waist-Slot11  Belt of the Four Winds (Exaltation)` row under it.
  const socket = row({ key: BELT, place: 'equipped', location: 'Waist-Slot11', exaltation: true, containment: 'socket', parentName: BELT, line: 15 })
  assert.equal(equippedHaste([[BELT, [worn]]], byKey), 52, 'Amplification empty (no -Slot11 row): the +11 rule, 41 + 11')
  assert.equal(equippedHaste([[BELT, [worn, socket]]], byKey), 57, 'amplified: + floor(10% of 52)')
  // A -Slot11 row belongs to the item at its own location only, and below +11 the slot does not exist.
  const other = row({ key: BELT, place: 'equipped', location: 'Primary-Slot11', exaltation: true, containment: 'socket', line: 15 })
  assert.equal(equippedHaste([[BELT, [worn, other]]], byKey), 52)
  assert.equal(equippedHaste([[BELT, [{ ...worn, tier: 10 }, socket]]], byKey), 51)
})

test('the Plan tab reads worn haste as the Gear tab does (ownedSide, wornHasteAt): the belt +11 amplified 57%, empty 52%, +3 44%', () => {
  const BELT = 'belt of the four winds'
  const byKey = new Map<string, GearRow>([[BELT, { ...gear(BELT), slots: ['WAIST'], stats: { AC: 5, HASTE: 41 } }]])
  const worn = row({ key: BELT, place: 'equipped', location: 'Waist', tier: 11, slot: 'WAIST', line: 10 })
  const socket = row({ key: BELT, place: 'equipped', location: 'Waist-Slot11', exaltation: true, containment: 'socket', parentName: BELT, line: 15 })
  const read = (rows: OwnershipRow[]): [number, number] => {
    const side = ownedSide(ownedKeysOf(gearOwnershipMap([[BELT, rows]], [])), byKey, { role: 'tank', classes: ['WAR'] })
    return [side.haste[0]?.haste ?? 0, equippedHaste([[BELT, rows]], byKey)]
  }
  assert.deepEqual(read([worn, socket]), [57, 57], 'amplified: 41 + 11 + floor(10% of 52)')
  assert.deepEqual(read([worn]), [52, 52], 'Amplification empty: the +11 rule')
  assert.deepEqual(read([{ ...worn, tier: 3 }]), [44, 44], 'a +3: +1 a tier')
})
