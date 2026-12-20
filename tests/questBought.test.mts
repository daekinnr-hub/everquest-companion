// What the log saw paid for an item (shared/quests/questBought.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boughtOf } from '../src/shared/quests/questBought'
import type { BoughtRow } from '../src/shared/crafting'

const row = (item: string, copper: number): BoughtRow => ({ item, qty: 1, copper, lastQty: 1, lastCopper: copper, merchant: 'Klok Foob', ts: copper })

test('a purchase is found by the counting key: case, marks and a +N aside', () => {
  const bought = [row('Bat Wing', 1), row("Ogre's Eye +2", 2)]
  assert.equal(boughtOf('bat wing', bought), bought[0])
  assert.equal(boughtOf('Ogres Eye', bought), bought[1])
  assert.equal(boughtOf('Rat Ears', bought), undefined)
  assert.equal(boughtOf('Bat Wing', undefined), undefined)
})

test('two spellings of one item: the first listed answers, as walking the list did', () => {
  const bought = [row('Bat Wing +1', 1), row('Bat Wing', 2)]
  assert.equal(boughtOf('Bat Wing', bought), bought[0])
})

test('a new list of purchases is read on its own', () => {
  const before = [row('Bat Wing', 1)]
  assert.equal(boughtOf('Rat Ears', before), undefined)
  const after = [...before, row('Rat Ears', 3)]
  assert.equal(boughtOf('Rat Ears', after), after[1])
})
