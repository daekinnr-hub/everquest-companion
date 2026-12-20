// Where loadouts can be swapped (shared/zoneLoadoutSwap.ts; owner, 2026-12-12): cities by the wiki's rule,
// the zones a player tried, and silence everywhere else.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadoutSwapAt } from '../src/shared/zoneLoadoutSwap'
import { ZONES, zoneEntryFor } from '../src/shared/zones'

const at = (name: string): boolean | null => {
  const stem = zoneEntryFor(name)?.short
  assert.ok(stem !== undefined, `${name} is in the zone table`)
  return loadoutSwapAt(stem)
}

test('the zones players tried, by the names the log prints', () => {
  for (const yes of ['Cabilis', 'The Field of Bone', 'Lake of Ill Omen', 'New Sebilis Expedition', 'East Freeport']) assert.equal(at(yes), true, yes)
  for (const no of ['The Overthere', 'Timorous Deep', 'Howling Stones', 'The Emerald Jungle', 'The City of Mist', "Karnor's Castle", 'Temple of Droga', 'The Skyfire Mountains', "Trakanon's Teeth"]) assert.equal(at(no), false, no)
})

test('Steamfont Mountains is a yes on the owner`s word (2026-12-14: "apparently in steamfont you can change loadout")', () => {
  assert.equal(at('Steamfont Mountains'), true)
  assert.equal(loadoutSwapAt('steamfont'), true)
})

test('every city is a yes by the wiki`s rule; a zone nobody tried is silent', () => {
  for (const z of ZONES) if (z.city === true) assert.equal(loadoutSwapAt(z.short), true, z.name)
  for (const unknown of ['Chardok', 'The Dreadlands', 'Befallen']) assert.equal(at(unknown), null, unknown)
  assert.equal(loadoutSwapAt(null), null)
  assert.equal(loadoutSwapAt('nosuchzone'), null)
})
