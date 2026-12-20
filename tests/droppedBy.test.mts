// shared/droppedBy.ts: where the player looted an item. Who drops it is tests/itemPage.test.mts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keepSameRows, lootedPlaceText, lootedPlaces } from '../src/shared/droppedBy'

test('an item nothing was added to keeps its array in the next index', () => {
  const [a, b, c] = [1, 2, 3].map((ts) => ({ ts, item: 'x' }))
  const last = new Map([['gem', [a]], ['silk', [b]]])
  const next = keepSameRows(new Map([['gem', [a]], ['silk', [b, c]]]), last)
  assert.equal(next.get('gem'), last.get('gem'))
  assert.deepEqual(next.get('silk'), [b, c])
})

test('where you looted an item: one place whatever the zone tier, most often first, a destroy left out (owner 2026-12-12)', () => {
  const item = "Juggernaut's Trinket"
  const places = lootedPlaces([
    { ts: 1, item, source: 'Chest', zone: "Karnor's Castle - Group" },
    { ts: 2, item, source: 'a drolvarg', zone: "Karnor's Castle" },
    { ts: 3, item, source: 'Chest', zone: "Karnor's Castle - Group 1 (Awakened)" },
    { ts: 4, item, disposition: 'destroyed', zone: 'Cabilis' },
    { ts: 5, item }
  ])
  assert.deepEqual(places, [
    { source: 'Chest', zone: "Karnor's Castle", count: 2, lastTs: 3 },
    { source: 'a drolvarg', zone: "Karnor's Castle", count: 1, lastTs: 2 }
  ])
  const day = (ts: number): string => `day ${String(ts)}`
  assert.deepEqual(places.map((p) => lootedPlaceText(p, day)), ["Karnor's Castle \u00b7 Chest (2 times, last day 3)", "Karnor's Castle \u00b7 a drolvarg (day 2)"])
  assert.equal(lootedPlaceText({ source: undefined, zone: 'Cabilis', count: 1, lastTs: 9 }, day), 'Cabilis (day 9)')
})
