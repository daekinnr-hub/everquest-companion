// "Did I ever get this item?" on a quest step's side panel (owner, 2026-12-06: "for items i've looted before but no
// longer in inventory maybe just someway to say like total looted? This way i know if i ever acquired the item or
// not?", "in the side panel"): shared/quests/questEverAcquired.ts, and the count `lootedFrom` now keeps.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NEVER_ACQUIRED_LINE, everAcquiredLine, otherAcquiredFrom } from '../src/shared/quests/questEverAcquired'
import { lootedFrom, questCountKey } from '../src/shared/quests/questEvidence'
import type { CraftingSnap } from '../src/shared/crafting'
import type { LootEvent } from '../src/shared/types'

const NOV12 = Date.UTC(2026, 10, 12, 20, 0, 0)
const DAY = 86_400_000

test('lootedFrom sums every loot line, stacks and sold ones too, and keeps the newest row', () => {
  const loot: LootEvent[] = [
    { ts: NOV12 - 2 * DAY, item: 'Heart of Frost', source: 'a goblin wizard', zone: 'Permafrost Keep' },
    { ts: NOV12, item: 'Heart of Frost', source: 'a goblin wizard', zone: 'Permafrost Keep', disposition: 'sold' },
    { ts: NOV12 - DAY, item: 'Heart of Frost', source: 'a goblin wizard', zone: 'Permafrost Keep' },
    { ts: NOV12 - DAY, item: 'Bone Chips', count: 6, zone: 'Befallen' },
    { ts: NOV12, item: 'Bone Chips', count: 2, zone: 'Befallen' }
  ]
  const looted = lootedFrom(loot, questCountKey)
  assert.deepEqual(looted[questCountKey('Heart of Frost')], { ts: NOV12, count: 3, source: 'a goblin wizard', zone: 'Permafrost Keep' })
  assert.equal(looted[questCountKey('Bone Chips')]?.count, 8)
})

test('lootedFrom skips destroy rows: not a loot, and never the newest row (review of 0.1.66)', () => {
  const loot: LootEvent[] = [
    { ts: NOV12 - DAY, item: 'Bone Chips', count: 6, source: 'a skeleton', zone: 'Befallen' },
    // `You successfully destroyed 6 Bone Chips.`: the loot lane's destroy row, no source
    { ts: NOV12, item: 'Bone Chips', count: 6, disposition: 'destroyed' }
  ]
  assert.deepEqual(lootedFrom(loot, questCountKey)[questCountKey('Bone Chips')], { ts: NOV12 - DAY, count: 6, source: 'a skeleton', zone: 'Befallen' })
  assert.equal(lootedFrom([{ ts: NOV12, item: 'Rusty Dagger', disposition: 'destroyed' }], questCountKey)[questCountKey('Rusty Dagger')], undefined)
})

test('the line: "Looted 3 times · last <date> (<zone>)", once for one, nothing for none', () => {
  const line = everAcquiredLine({ ts: NOV12, count: 3, zone: 'Permafrost Keep' }, undefined)
  assert.equal(line, `Looted 3 times · last ${new Date(NOV12).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (Permafrost Keep)`)
  assert.match(everAcquiredLine({ ts: NOV12, count: 1 }, undefined) ?? '', /^Looted once · last [A-Z][a-z]{2} \d{1,2}, 2026$/)
  assert.equal(everAcquiredLine(undefined, undefined), null)
  assert.equal(everAcquiredLine(undefined, {}), null)
})

test('other roads: bought, crafted, given and received, each with its own verb; "last" is the newest of any road', () => {
  const crafting = {
    items: [{ item: 'Jagged Blade of War', made: 1, failed: 2, trivial: 0, raises: 0, firstTs: NOV12, lastTs: NOV12 + 3 * DAY, sessionMade: 0, sessionFailed: 0, sessionRaises: 0 }],
    bought: [{ item: 'Keg of Vox Tail Ale', qty: 2, copper: 100, lastQty: 1, lastCopper: 50, merchant: 'a clockwork merchant', zone: 'Ak`Anon', ts: NOV12 + DAY }],
    levels: [],
    spans: [],
    sold: [],
    depot: []
  } as unknown as CraftingSnap
  const arrivals = {
    gotTs: [NOV12 + 2 * DAY, NOV12 + 4 * DAY, NOV12 + 5 * DAY],
    gotItem: ['Dungeon Crawlers Reincarnation Token', 'Token of Reclamation', 'Bixie Stinger'],
    gotVia: ['given', 'inventory', 'bought'],
    gotCount: [1, 1, 1]
  }
  const other = otherAcquiredFrom(crafting, arrivals, questCountKey)
  assert.deepEqual(other[questCountKey('Keg of Vox Tail Ale')], { bought: { n: 2, ts: NOV12 + DAY, zone: 'Ak`Anon' } })
  assert.deepEqual(other[questCountKey('Jagged Blade of War')], { crafted: { n: 1, ts: NOV12 + 3 * DAY } })
  assert.equal(other[questCountKey('Dungeon Crawlers Reincarnation Token')]?.given?.n, 1)
  assert.equal(other[questCountKey('Token of Reclamation')]?.received?.n, 1)
  assert.equal(other[questCountKey('Bixie Stinger')]?.bought?.n, 1)

  const ale = everAcquiredLine({ ts: NOV12, count: 1, zone: 'Ak`Anon' }, other[questCountKey('Keg of Vox Tail Ale')])
  assert.match(ale ?? '', /^Looted once, bought 2 times · last .+ \(Ak`Anon\)$/)
  // a crafted item names no zone, so the newest road (crafted) shows none
  assert.match(everAcquiredLine(undefined, other[questCountKey('Jagged Blade of War')]) ?? '', /^Crafted once · last [A-Z][a-z]{2} \d{1,2}, 2026$/)
})

test('no snapshots, no rows; a made count of 0 (only failed combines) is not an arrival', () => {
  assert.deepEqual(otherAcquiredFrom(null, null, questCountKey), {})
  const failedOnly = { items: [{ item: 'Rebreather', made: 0, failed: 4, lastTs: NOV12 }], bought: [] } as unknown as CraftingSnap
  assert.deepEqual(otherAcquiredFrom(failedOnly, undefined, questCountKey), {})
})

test('never acquired: the panel says so in words, not a blank (owner 2026-12-06, Heart of Frost)', () => {
  assert.equal(everAcquiredLine(undefined, undefined) ?? NEVER_ACQUIRED_LINE, 'Never looted (your log, all time)')
})
