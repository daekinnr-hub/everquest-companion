// The Loot tab's "N items hidden by filters" (owner, 2026-12-14: "just say N items hidden by filters or
// something"): `lootFilter.eraHiddenCount` counts the items, by counting key, that the Era chip alone keeps off
// the list, looted and held-only together, and never a name whose era marks have not come back yet.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eraHiddenCount } from '../src/renderer/src/features/loot/lootFilter'

const rows = [
  { countKey: 'imbued fighters staff', item: 'Imbued Fighters Staff +2' },
  { countKey: 'imbued fighters staff', item: 'Imbued Fighters Staff' },
  { countKey: 'rusty short sword', item: 'Rusty Short Sword' },
  { countKey: 'scarab claw', item: 'Scarab Claw' },
  { countKey: 'waiting item', item: 'Waiting Item' }
]
const KUNARK = new Set(['Imbued Fighters Staff +2', 'Imbued Fighters Staff', 'Scarab Claw', 'Waiting Item'])
const inEra = (item: string): boolean => !KUNARK.has(item)
const known = (item: string): boolean => item !== 'Waiting Item'

test('counts each hidden item once, by counting key', () => {
  assert.equal(eraHiddenCount(rows, inEra, known), 2)
})

test('a name whose marks have not landed is not counted', () => {
  assert.equal(eraHiddenCount(rows, inEra, () => true), 3)
})

test('nothing while the chip limits nothing, or when everything is listed', () => {
  assert.equal(eraHiddenCount(rows, undefined, known), 0)
  assert.equal(eraHiddenCount(rows, () => true, known), 0)
  assert.equal(eraHiddenCount([], inEra, known), 0)
})
