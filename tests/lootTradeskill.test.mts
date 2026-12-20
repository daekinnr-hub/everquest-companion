// The Loot tab's "Hide tradeskill items" chip (owner, 2026-12-16: "it should filter everything, why would it filter only
// notable pickups?"): one rule over the item marks, the same as the full record's; the flat ledger, the held-only tail
// and the Notable pickups strip all leave out what it names; the hidden count is by item, whatever its tier.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isTradeskillOnly, isTradeskillOnlyMarks, marksOf } from '../src/shared/itemKnowledge'
import { filterKeyedLoot, leftOutCount, stripOrder } from '../src/renderer/src/features/loot/lootFilter'
import { buildOwnedRows } from '../src/renderer/src/features/loot/ownedItems'
import type { KeyedLoot } from '../src/renderer/src/features/loot/lootGrouping'
import type { ItemKnowledge } from '../src/shared/types'

const BASE = { name: 'x', lore: false, quest: true, questUses: [], recipes: [{ recipe: 'Gnome Kabobs' }] } as unknown as ItemKnowledge
const stats = (slot: string): ItemKnowledge['stats'] => ({ flags: [], stats: [], saves: [], effects: [], exaltationSlots: [], extras: [], slot }) as unknown as ItemKnowledge['stats']

test('an ingredient no quest takes is tradeskill-only; a quest item, lore, a weapon and what no recipe takes are not', () => {
  const cases: [string, ItemKnowledge, boolean][] = [
    ['ingredient', BASE, true],
    ['quest item', { ...BASE, questUses: [{ quest: 'Corrupt Guards', source: 'quests', role: 'required' }] } as ItemKnowledge, false],
    ['lore', { ...BASE, lore: true }, false],
    ['weapon', { ...BASE, stats: stats('PRIMARY SECONDARY') }, false],
    ['no recipe', { ...BASE, recipes: [] }, false]
  ]
  for (const [name, k, want] of cases) {
    assert.equal(isTradeskillOnly(k), want, name)
    assert.equal(isTradeskillOnlyMarks(marksOf(k)), want, `${name}, by its marks`)
  }
})

const row = (item: string, ts: number): KeyedLoot => ({ item, ts, itemKey: item.toLowerCase(), countKey: item.toLowerCase().replace(/ \+\d+$/, '') }) as KeyedLoot
const meat = (item: string): boolean => item.startsWith('Gnome Meat')

test('the flat ledger and the held-only tail leave out what the chip names, and nothing while it is off', () => {
  const keyed = [row('Gnome Meat', 1), row('Rusty Axe', 2), row('Gnome Meat', 3)]
  const ask = { keyed, questOnly: false, match: null, isQuestItem: () => false }
  assert.deepEqual(filterKeyedLoot({ ...ask, leaveOut: meat }).map((e) => e.item), ['Rusty Axe'])
  assert.equal(filterKeyedLoot(ask).length, 3)
  const source = [{ key: 'gnome meat', name: 'Gnome Meat', inv: 4, net: 4 }, { key: 'rusty axe', name: 'Rusty Axe', inv: 1, net: 1 }] as unknown as Parameters<typeof buildOwnedRows>[0]['source']
  const held = { source, questOnly: false, match: null, isQuestItem: () => false }
  assert.deepEqual(buildOwnedRows({ ...held, leaveOut: meat }).map((r) => r.item), ['Rusty Axe'])
  assert.equal(buildOwnedRows(held).length, 2)
})

test('the hidden count is one per item, whatever its tier', () => {
  assert.equal(leftOutCount([row('Gnome Meat', 1), row('Gnome Meat +1', 2), row('Rusty Axe', 3)], meat), 1)
})

test('Notable pickups: the ingredients come after the rest while shown, and not at all while hidden', () => {
  const notable = [{ item: 'Gnome Meat' }, { item: 'Tashan Coin' }, { item: 'Crushbone Belt' }]
  assert.deepEqual(stripOrder(notable, false, meat).map((n) => n.item), ['Tashan Coin', 'Crushbone Belt', 'Gnome Meat'])
  assert.deepEqual(stripOrder(notable, true, meat).map((n) => n.item), ['Tashan Coin', 'Crushbone Belt'])
})
