// The Timers tab's zone view holds every tier of the zone you stand in (owner, 2026-12-14: "don't
// restrict by difficulty, show all +0 through +4"). The tier-free key is `zones.zoneKey`, read over
// the zone-line shapes the owner's log prints (MEASURED.md "Instance lines", crawl_kills.rs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zoneBaseName, zoneKey } from '../src/shared/zones.ts'
import {
  respawnInZoneAllTiers,
  respawnRowTier,
  respawnTieredZones,
  respawnZoneHeading
} from '../src/shared/respawnTiers.ts'

/** Every tier of one zone, as its zone lines read: +0 bare, then the four named tiers. */
const SEBILIS = [
  'The Ruins of Sebilis',
  'The Ruins of Sebilis 1 (Awakened)',
  'The Ruins of Sebilis 2 (Adaptive)',
  'The Ruins of Sebilis 3 (Fused)',
  'The Ruins of Sebilis 4 (Refined)'
]

test('the tier-free key folds every tier, instance and crawl line of a zone onto one key', () => {
  for (const z of SEBILIS) assert.equal(zoneKey(z), 'ruins of sebilis', z)
  assert.equal(zoneKey('The Ruins of Sebilis 4 (Refined) [instance 17]'), 'ruins of sebilis')
  assert.equal(zoneKey('The Plane of Fear - Group 4 (Refined)'), zoneKey('The Plane of Fear'))
  assert.equal(zoneKey("Veeshan's Peak - Group 2 (Adaptive)"), zoneKey("Veeshan's Peak"))
  assert.equal(zoneKey('Kedge Keep - Group 0 (Normal)'), zoneKey('Kedge Keep'))
  assert.equal(zoneKey('Kedge Keep - Group'), zoneKey('Kedge Keep'))
  assert.equal(zoneKey("Nagafen's Lair - Solo"), zoneKey("Nagafen's Lair"))
  assert.equal(zoneKey('The Plane of Sky (Awakened)'), zoneKey('The Plane of Sky'))
  // A different zone that shares a word stays apart.
  assert.notEqual(zoneKey('New Sebilis Expedition 4 (Refined)'), zoneKey('The Ruins of Sebilis'))
})

test('the zone reads without its tier, case and article kept', () => {
  for (const z of SEBILIS) assert.equal(zoneBaseName(z), 'The Ruins of Sebilis', z)
  assert.equal(zoneBaseName('The Plane of Fear - Group 4 (Refined)'), 'The Plane of Fear')
  assert.equal(zoneBaseName('Lake Nerius 4 (Refined) [instance 17]'), 'Lake Nerius')
})

test('the zone tab holds every tier of the zone you stand in, and nothing of another zone', () => {
  const items = [
    ...SEBILIS.map((zone) => ({ zone })),
    { zone: 'The Ruins of Sebilis 4 (Refined) [instance 17]' },
    { zone: 'The Ruins of Sebilis - Group 3 (Fused)' },
    { zone: 'New Sebilis Expedition 4 (Refined)' },
    { zone: 'Befallen 2 (Adaptive)' },
    { zone: '' }
  ]
  const here = respawnInZoneAllTiers(items, 'The Ruins of Sebilis 2 (Adaptive)')
  assert.deepEqual(
    here.map((i) => i.zone),
    [...SEBILIS, 'The Ruins of Sebilis 4 (Refined) [instance 17]', 'The Ruins of Sebilis - Group 3 (Fused)']
  )
  // Standing in the bare +0 line is the same view.
  assert.deepEqual(respawnInZoneAllTiers(items, 'The Ruins of Sebilis'), here)
  // An open-world zone with no tier holds just itself, as before.
  assert.deepEqual(respawnInZoneAllTiers([{ zone: 'East Commonlands' }, { zone: 'Befallen' }], 'East Commonlands'), [
    { zone: 'East Commonlands' }
  ])
  // Before any zone line, the empty zone is its own bucket (respawnInZone's rule).
  assert.deepEqual(respawnInZoneAllTiers(items, ''), [{ zone: '' }])
})

test('a clock in a tiered zone wears its tier, +0 included; an open-world zone wears none', () => {
  const tiered = respawnTieredZones(['The Ruins of Sebilis 2 (Adaptive)', 'The Ruins of Sebilis', 'East Commonlands'])
  assert.deepEqual([...tiered], ['ruins of sebilis'])
  assert.deepEqual(
    SEBILIS.map((z) => respawnRowTier(z, tiered)),
    [0, 1, 2, 3, 4]
  )
  assert.equal(respawnRowTier('The Ruins of Sebilis 4 (Refined) [instance 17]', tiered), 4)
  assert.equal(respawnRowTier('East Commonlands', tiered), null)
  // A crawl or an instance line marks its zone as tiered too.
  const crawl = respawnTieredZones(['Kedge Keep - Group', 'Lake Nerius [instance 3]'])
  assert.equal(respawnRowTier('Kedge Keep', crawl), 0)
  assert.equal(respawnRowTier('Lake Nerius', crawl), 0)
  // A zone only ever seen bare is open world: no chip.
  assert.equal(respawnRowTier('The Ruins of Sebilis', respawnTieredZones(['The Ruins of Sebilis'])), null)
})

test('the title names the zone without its tier and says when it spans tiers', () => {
  const tiered = respawnTieredZones(['The Ruins of Sebilis 2 (Adaptive)'])
  assert.deepEqual(respawnZoneHeading('The Ruins of Sebilis 2 (Adaptive)', tiered), {
    name: 'The Ruins of Sebilis',
    allTiers: true
  })
  assert.deepEqual(respawnZoneHeading('The Ruins of Sebilis', tiered), { name: 'The Ruins of Sebilis', allTiers: true })
  assert.deepEqual(respawnZoneHeading('East Commonlands', tiered), { name: 'East Commonlands', allTiers: false })
  assert.deepEqual(respawnZoneHeading('', tiered), { name: '', allTiers: false })
})
