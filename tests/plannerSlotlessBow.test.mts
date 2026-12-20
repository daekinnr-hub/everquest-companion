// A BOW WHOSE PAGE STATES NO SLOT goes in the Range slot (src/main/planner/effectIndex.ts `slotsOf`,
// 2026-12-16 delta: the Deadeye Shortbow page writes no Slot or Skill line, so its worn effect arrived
// slotless and R2's default filter hid it). Narrow: a stated slot is never overridden and the curated
// layer still wins; only an Archery skill, or no skill with a weapon's Range, DMG and Delay and a bow's name.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildPlannerIndex, slotsOf } from '../src/main/planner/effectIndex'
import type { ResearchedKnowledge } from '../src/main/itemsResearch'
import type { ItemStatBlock } from '../src/shared/itemStats'
import type { EquipSlot } from '../src/shared/planner/types'

const item = (name: string, stats: Partial<ItemStatBlock>, research?: ResearchedKnowledge['research']): ResearchedKnowledge =>
  ({
    name,
    lore: false,
    quest: false,
    questUses: [],
    stats: { flags: [], stats: [], saves: [], effects: [], exaltationSlots: [], extras: [], ...stats },
    ...(research === undefined ? {} : { research })
  }) as unknown as ResearchedKnowledge

// The Deadeye Shortbow page's own block: "DMG: 15 Delay: 43 / Range: 50 / DEX: 5 / Effect: [[Deadeye]] (Worn)"
const DEADEYE = { dmg: 15, atkDelay: 43, range: '50' }

test('a bow whose page states no slot is a Range-slot item: the Deadeye Shortbow shape, and an Archery skill', () => {
  assert.deepEqual(slotsOf(item('Deadeye Shortbow', DEADEYE), []), ['RANGE'])
  assert.deepEqual(slotsOf(item('Some Longbow', DEADEYE), []), ['RANGE'])
  assert.deepEqual(slotsOf(item('Some Crossbow', DEADEYE), []), ['RANGE'])
  assert.deepEqual(slotsOf(item('Hunting Tool', { skill: 'Archery', dmg: 7, atkDelay: 30 }), []), ['RANGE'])
})

test('never over a stated slot, never over the curated layer, never a part or an arrow', () => {
  const primary: EquipSlot[] = ['PRIMARY']
  // a stated slot stands, even one the normalizer could not key
  assert.deepEqual(slotsOf(item('Coldain Crossbow', { ...DEADEYE, skill: 'Archery', slot: 'RANGE PRIMARY' }), ['RANGE', 'PRIMARY']), ['RANGE', 'PRIMARY'])
  assert.deepEqual(slotsOf(item('Odd Bow', { ...DEADEYE, slot: 'SOMEWHERE' }), []), [])
  // the curated layer wins
  assert.deepEqual(slotsOf(item('Deadeye Shortbow', DEADEYE, { slots: primary }), []), primary)
  // tradeskill parts named for a bow state no Range line
  assert.deepEqual(slotsOf(item('Ashwood Bow Staff', {}), []), [])
  assert.deepEqual(slotsOf(item('Standard Bow Cam', {}), []), [])
  // a bow's name with no weapon lines, an arrow's lines with no bow's name, another skill
  assert.deepEqual(slotsOf(item('Shortbow', { range: '50' }), []), [])
  assert.deepEqual(slotsOf(item('Crude Arrow', DEADEYE), []), [])
  assert.deepEqual(slotsOf(item('Throwing Bow', { ...DEADEYE, skill: 'Throwing' }), []), [])
})

test('in the committed corpus: the Deadeye Shortbow donates its worn Deadeye from the Range slot', () => {
  const donor = buildPlannerIndex(itemsJson as unknown as ItemDbFile).donors.find((d) => d.name === 'Deadeye Shortbow')
  // the page may later state its slot, or go; the rule is what is pinned above
  if (donor === undefined) return
  assert.deepEqual(donor.slots, ['RANGE'])
  assert.equal(donor.socket, 'worn')
})
