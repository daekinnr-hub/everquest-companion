// tests/collectionsMoveIn.test.mts — the Collections tab's "move it in" hint (owner, 2026-12-08):
// a collection piece the character holds in storage says where it is and to move it into the
// collection window; the Equipment key ring is a place of its own, not "Held".
// Run: `node --import tsx --test tests/collectionsMoveIn.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HELD_ORDER, heldByItem, heldLine, heldPlace, moveInHint, type HeldCopy } from '../src/shared/collections/held.ts'
import type { CollectionCatalogue } from '../src/shared/collections/catalogue.ts'
import type { OwnershipRow } from '../src/shared/planner/ownership.ts'

function row(over: Partial<OwnershipRow>): OwnershipRow {
  return {
    key: 'x', name: 'x', rawName: 'x', place: 'inventory', location: 'General 1', count: 1, section: 'Location',
    exaltation: false, containment: 'top', itemId: 0, line: 1, ...over
  }
}

const cat = { items: [{ itemId: 7, name: 'Sky Blade' }, { itemId: 8, name: 'Sky Helm' }] } as unknown as CollectionCatalogue

test('a key ring row is held On key ring, with its category, not "Held"', () => {
  const held = heldByItem(cat, [row({ itemId: 7, place: 'keyring', location: '', section: 'KeyRing', keyRingCategory: 'Equipment', tier: 2 })])
  assert.equal(heldPlace(held.get(7)), 'keyring')
  assert.equal(heldLine(held.get(7)), 'On key ring +2')
  assert.equal(held.get(7)?.[0].keyRing, 'Equipment')
  assert.ok(HELD_ORDER.indexOf('keyring') < HELD_ORDER.indexOf('other'))
})

test('each storage place names itself and says to move the piece into the collection window', () => {
  const one = (c: HeldCopy): string | null => moveInHint([c])
  assert.equal(one({ place: 'hoard', count: 1 }), "In your Dragon's Hoard: Add All From Inventory skips it, so drag it into the collection window")
  assert.equal(one({ place: 'keyring', count: 1, keyRing: 'Equipment' }), 'On your Equipment key ring: Add All From Inventory skips it, so drag it into the collection window')
  assert.equal(one({ place: 'keyring', count: 1 }), 'On your key ring: Add All From Inventory skips it, so drag it into the collection window')
  assert.equal(one({ place: 'bank', count: 1 }), 'In your bank: Add All From Inventory picks it up')
  assert.equal(one({ place: 'sharedBank', count: 1 }), 'In your shared bank: Add All From Inventory skips it, so drag it into the collection window')
  assert.equal(one({ place: 'bag', count: 1 }), 'In your bags: Add All From Inventory picks it up')
  assert.equal(one({ place: 'depot', count: 1 }), 'In your tradeskill depot: take it out to your bags, then Add All From Inventory')
})

test('no hint for a missing piece, a worn-only piece, or an unknown place; a worn piece with a spare in storage points at the spare', () => {
  assert.equal(moveInHint(undefined), null)
  assert.equal(moveInHint([]), null)
  assert.equal(moveInHint([{ place: 'worn', count: 1 }]), null, 'a piece you wear is not told to come off')
  assert.equal(moveInHint([{ place: 'other', count: 1 }]), null)
  const held = heldByItem(cat, [row({ itemId: 8, place: 'bank', location: 'Bank3' }), row({ itemId: 8, place: 'equipped', location: 'Head' })])
  assert.equal(moveInHint(held.get(8)), 'In your bank: Add All From Inventory picks it up')
})
