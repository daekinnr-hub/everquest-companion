// The Bazaar's facts filters (src/shared/bazaarFacts.ts): Hide No Drop, Tradeskill and Quest, on
// what the item marks say, and the Quest box's choices.
import test from 'node:test'
import assert from 'node:assert/strict'
import { asksWhatItIs, factsAsked, factsPass, questNamesOf, type BazaarFacts } from '../src/shared/bazaarFacts.ts'
import { countBazaarItems, selectBazaarItems, summarizeBazaarItems } from '../src/shared/bazaar.ts'

const none = { hideNoTrade: false, tradeskill: '', quest: '' }
const meat: BazaarFacts = { noTrade: false, tradeskills: ['Baking'], quests: ['Gnome Kabobs for Grandma'] }
const sword: BazaarFacts = { noTrade: true, tradeskills: [], quests: ['Warrior · Test of Blood'] }

test('nothing asked keeps everything, known or not', () => {
  assert.equal(factsAsked(none), false)
  assert.equal(factsAsked({ ...none, quest: '  ' }), false)
  for (const f of [meat, sword, undefined]) assert.equal(factsPass(f, none), true)
})

test('Hide No Drop leaves out only what the wiki marks', () => {
  const f = { ...none, hideNoTrade: true }
  assert.equal(factsAsked(f), true)
  assert.equal(factsPass(sword, f), false)
  assert.equal(factsPass(meat, f), true)
  assert.equal(factsPass(undefined, f), true, 'an unknown item is not marked')
  assert.equal(factsPass(sword, f, true), true, 'he sold one himself, so the mark is wrong')
  assert.equal(factsPass(sword, { ...f, tradeskill: 'Baking' }, true), false, 'the other filters still ask')
})

test('Tradeskill keeps what that skill uses or makes; an unknown item is not known to', () => {
  const f = { ...none, tradeskill: 'Baking' }
  assert.equal(factsPass(meat, f), true)
  assert.equal(factsPass(sword, f), false)
  assert.equal(factsPass(undefined, f), false)
  assert.equal(factsPass(meat, { ...none, tradeskill: 'Pottery' }), false)
})

test('Class and Item type read the trade facts; ALL is every class', () => {
  const scroll: BazaarFacts = { noTrade: false, tradeskills: [], quests: [], kind: 'spell', classes: ['SHM'] }
  const potion: BazaarFacts = { ...scroll, kind: 'trade', classes: ['ALL'] }
  assert.equal(factsAsked({ ...none, cls: 'SHM' }), true)
  assert.equal(asksWhatItIs({ ...none, hideNoTrade: true }), false)
  assert.equal(asksWhatItIs({ ...none, kind: 'spell' }), true)
  assert.deepEqual([scroll, potion, meat, undefined].map((x) => factsPass(x, { ...none, cls: 'SHM' })), [true, true, false, false])
  assert.equal(factsPass(scroll, { ...none, cls: 'WAR' }), false)
  assert.deepEqual([scroll, potion, meat, undefined].map((x) => factsPass(x, { ...none, kind: 'spell' })), [true, false, false, false])
})

test('Quest matches part of a quest name, any case, and stacks with the others', () => {
  assert.equal(factsPass(meat, { ...none, quest: 'grandma' }), true)
  assert.equal(factsPass(meat, { ...none, quest: ' Kabobs ' }), true)
  assert.equal(factsPass(sword, { ...none, quest: 'test of blood' }), true)
  assert.equal(factsPass(meat, { ...none, quest: 'blood' }), false)
  assert.equal(factsPass(undefined, { ...none, quest: 'blood' }), false)
  assert.equal(factsPass(sword, { hideNoTrade: true, tradeskill: '', quest: 'blood' }), false, 'No Drop still hides it')
})

test('the Quest box offers every quest of the listed items once, sorted', () => {
  const facts: Record<string, BazaarFacts> = { 'Gnome Meat': meat, 'A Sword': sword, Spices: { ...meat, quests: ['Gnome Kabobs for Grandma'] } }
  assert.deepEqual(questNamesOf(['Spices', 'A Sword', 'Gnome Meat', 'Unknown'], (n) => facts[n]), ['Gnome Kabobs for Grandma', 'Warrior · Test of Blood'])
  assert.deepEqual(questNamesOf([], () => undefined), [])
})

test('Hide No Drop counts the entries it alone keeps off, and switching it off brings exactly those back', () => {
  const sold = (item: string, price: number) => ({ day: '2026-12-15', dir: 'sell' as const, item, tier: 0, n: 1, unpriced: 0, min: price, max: price, sum: price, prices: [price] })
  const every = summarizeBazaarItems({ rows: [sold('Bound Sword', 500), sold('Bound Shield', 2), sold('Free Sword', 300), sold('Unknown Gem', 100)] }, {})
  const facts: Record<string, BazaarFacts> = {
    'Bound Sword': { noTrade: true, tradeskills: [], quests: [] },
    'Bound Shield': { noTrade: true, tradeskills: [], quests: [] },
    'Free Sword': { noTrade: false, tradeskills: [], quests: [] }
  }
  const keepWith = (hideNoTrade: boolean) => (item: string): boolean => factsPass(facts[item], { hideNoTrade, tradeskill: '', quest: '' })
  const sort = { key: 'lastDay' as const, desc: true }
  const listed = (hideNoTrade: boolean, text = '', minPrice = 0): string[] =>
    selectBazaarItems(every, { text, dir: 'all', sort, keep: keepWith(hideNoTrade), minPrice }).items.map((i) => i.item)
  const hidden = (text = '', minPrice = 0): number =>
    countBazaarItems(every, { text, dir: 'all', keep: keepWith(false), minPrice }, (x) => facts[x.item]?.noTrade === true)
  assert.deepEqual(listed(true).sort(), ['Free Sword', 'Unknown Gem'])
  assert.equal(hidden(), 2)
  assert.equal(listed(false).length - listed(true).length, hidden(), 'the count is the rows the switch brings back')
  assert.equal(hidden('sword'), 1, 'the search still applies')
  assert.equal(hidden('', 10), 1, 'Price at least still applies')
})
