// The Chat tab's quick filters (shared/chatMentions.ts; owner, 2026-12-06: "Quick Filters: (Mentions Item) (Mentions
// NPC) (Mentions Zone) etc?").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildItemTextIndex } from '../src/shared/itemTextMatch'
import {
  NAME_BIT,
  buildNpcTextIndex,
  buildZoneTextIndex,
  cheapSpans,
  filterMentions,
  hasCheap,
  mentionCounts,
  nameBits,
  nameSpans,
  readMentionKinds,
  youPattern,
  type MentionIndexes
} from '../src/shared/chatMentions'

const IDX: MentionIndexes = {
  item: buildItemTextIndex(['Runed Bolster Belt', 'Ale', 'Heart of Frost']),
  npc: buildNpcTextIndex(['Lord Nagafen', 'a gnoll', 'an ice giant', 'Terror', 'Amber', 'Innoruuk', 'YOU', 'Rain', 'guano harvester']),
  zone: buildZoneTextIndex(['Plane of Hate', 'Lake Rathetear', 'Befallen', 'The Hole'])
}

test('item: the item links\' matcher, with the short everyday-word rule', () => {
  assert.equal(nameBits('anyone need an Runed Bolster Belt', IDX) & NAME_BIT.item, NAME_BIT.item)
  assert.equal(nameBits('grab an ale after', IDX) & NAME_BIT.item, 0)
})

test('npc: named mobs and NPCs, never "a"/"an" mobs, a one-word name only with its capital', () => {
  assert.equal(nameBits('Lord Nagafen is up', IDX) & NAME_BIT.npc, NAME_BIT.npc)
  assert.equal(nameBits('lord nagafen is up', IDX) & NAME_BIT.npc, NAME_BIT.npc, 'a multi-word name in any case')
  assert.equal(nameBits('killing a gnoll here', IDX) & NAME_BIT.npc, 0, 'an article mob is not a mention')
  assert.equal(nameBits('Terror dropped it', IDX) & NAME_BIT.npc, NAME_BIT.npc)
  assert.equal(nameBits('pure terror in there', IDX) & NAME_BIT.npc, 0, 'a one-word name needs its capital')
  assert.equal(nameBits('amber colored drink', IDX) & NAME_BIT.npc, 0)
  assert.equal(nameBits('YOU are wrong', IDX) & NAME_BIT.npc, 0, 'an all-caps one-word catalog name is left out')
  assert.equal(nameBits('Rain again today', IDX) & NAME_BIT.npc, 0, 'an ordinary word is left out')
  assert.equal(nameBits('a guano harvester', IDX) & NAME_BIT.npc, 0, 'a lower-case generic mob is left out')
})

test('zone: full names and the short forms players type', () => {
  assert.equal(nameBits('heading to Plane of Hate', IDX) & NAME_BIT.zone, NAME_BIT.zone)
  assert.equal(nameBits('LFG PoH', IDX) & NAME_BIT.zone, NAME_BIT.zone)
  assert.equal(nameBits('anyone in Seb tonight', IDX) & NAME_BIT.zone, NAME_BIT.zone)
  assert.equal(nameBits('i hate this', IDX) & NAME_BIT.zone, 0, 'an ordinary word is not a zone')
  assert.equal(nameBits('camping The Hole', IDX) & NAME_BIT.zone, NAME_BIT.zone)
  assert.equal(nameBits('stuck in the hole again', IDX) & NAME_BIT.zone, 0, 'a "The" name needs its capital')
})

test('nameSpans: NPC and zone spans left to right, never overlapping', () => {
  const s = nameSpans('Lord Nagafen in Plane of Hate', IDX)
  assert.deepEqual(s.map((x) => [x.kind, x.name]), [['npc', 'Lord Nagafen'], ['zone', 'Plane of Hate']])
})

test('you: your name as a whole word, never on your own line', () => {
  const you = youPattern('Drywrought')
  assert.ok(hasCheap('you', 'hey drywrought, you there?', you, false))
  assert.ok(!hasCheap('you', 'Drywroughtish is not you', you, false))
  assert.ok(!hasCheap('you', 'Drywrought here', you, true), 'the player\'s own line does not mention them')
  assert.equal(youPattern(''), null)
})

test('loc: a spot needs "loc", a sign or brackets; a plain "100, 200" is not one', () => {
  assert.ok(hasCheap('loc', 'it is at +2513, +920 under the tower', null, false))
  assert.ok(hasCheap('loc', 'loc 123, -456', null, false))
  assert.ok(hasCheap('loc', 'go to -6450, 2834', null, false))
  assert.ok(hasCheap('loc', 'spawn (733, 153)', null, false))
  assert.ok(!hasCheap('loc', 'selling 100, 200 each', null, false))
})

test('trade and lfg words', () => {
  assert.ok(hasCheap('trade', 'WTS Runed Bolster Belt', null, false))
  assert.ok(!hasCheap('trade', 'swtsy', null, false))
  assert.ok(hasCheap('lfg', 'LF2M for Seb', null, false))
  assert.ok(hasCheap('lfg', 'looking for group', null, false))
})

test('cheapSpans gives where each match is, for the highlight', () => {
  const spans = cheapSpans('WTS at +2513, +920', null, false)
  assert.deepEqual(spans.map((s) => [s.kind, s.name]), [['loc', '+2513, +920'], ['trade', 'WTS']])
})

test('filterMentions: every switched-on chip narrows; an unanswered name row is not kept yet', () => {
  const rows = [
    { m: 'WTS Runed Bolster Belt', mine: false },
    { m: 'WTS bone chips', mine: false },
    { m: 'Runed Bolster Belt anyone', mine: false },
    { m: 'not asked yet', mine: false }
  ]
  const bits = new Map(rows.slice(0, 3).map((r) => [r.m, nameBits(r.m, IDX)]))
  const of = (t: string): number | undefined => bits.get(t)
  assert.deepEqual(filterMentions(rows, ['trade', 'item'], of, null).map((r) => r.m), ['WTS Runed Bolster Belt'])
  assert.deepEqual(filterMentions(rows, ['item'], of, null).map((r) => r.m), ['WTS Runed Bolster Belt', 'Runed Bolster Belt anyone'])
  assert.equal(filterMentions(rows, [], of, null).length, 4)
  const c = mentionCounts(rows, of, null)
  assert.equal(c.counts.trade, 2)
  assert.equal(c.counts.item, 2)
  assert.equal(c.unanswered, 1)
})

test('readMentionKinds drops unknown kinds and repeats', () => {
  assert.deepEqual(readMentionKinds(['item', 'nope', 'item', 'lfg', 3]), ['item', 'lfg'])
  assert.deepEqual(readMentionKinds('x'), [])
})

test('markedPieces: item links always, the other matches only for chips that are on, never overlapping', async () => {
  const { markedPieces } = await import('../src/shared/chatMentions')
  const text = 'WTS Runed Bolster Belt at +2513, +920'
  const links = [{ start: 4, end: 22, name: 'Runed Bolster Belt' }]
  const cheap = cheapSpans(text, null, false)
  assert.deepEqual(markedPieces(links, [], cheap, new Set()).map((p) => p.kind), ['link'])
  assert.deepEqual(markedPieces(links, [], cheap, new Set(['trade', 'loc'])).map((p) => p.kind), ['trade', 'link', 'loc'])
})
