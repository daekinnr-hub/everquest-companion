// The Zone & loot overlay's mob key folds quotes (fix-mobkeys-1211): the log prints a backtick
// (`Garzicor`s Wraith`, and kills.rs keys its kills that way), the wiki page an apostrophe. Both are
// one mob: the lookup, the kill count and the row all go through the planner `mobKey`, which now
// starts from the shared `mobKey`. Saved hidden and pinned lists fold their quotes on read.
import test from 'node:test'
import assert from 'node:assert/strict'
import type { KillInfo } from '../src/shared/kills'
import type { MobEntry } from '../src/shared/types'
import { normalizeZoneLootConfig } from '../src/shared/zoneLoot'
import { buildZoneLootPack, type ZoneLootSources } from '../src/shared/zoneLootBuild'
import { findZoneMob, killCount } from '../src/shared/zoneLootView'

const SOURCES: ZoneLootSources = { item: () => null, respawn: () => null, raidMobs: new Set(), groups: {}, outOfEra: () => false }
const mob = (name: string, zone: string): MobEntry => ({ page: name, name, level: '50', zones: [zone] })
const kill = (display: string, count: number): KillInfo => ({ count, bestTier: 0, firstTs: 10, lastTs: 10, credited: count, display, tiers: {} })

test('a backtick lookup finds the apostrophe catalog row, and its kills', () => {
  const necro = buildZoneLootPack('Dragon Necropolis', [mob("Garzicor's Wraith", 'Dragon Necropolis')], SOURCES)
  const wraith = findZoneMob(necro, 'Garzicor`s Wraith')
  assert.equal(wraith?.name, "Garzicor's Wraith")
  assert.ok(wraith)
  assert.equal(killCount({ 'garzicor`s wraith': kill('Garzicor`s Wraith', 7) }, wraith), 7)
})

test("the catalog's two spellings of Innoruuk's Chosen in Plane of Hate are one row", () => {
  const hate = buildZoneLootPack('Plane of Hate', [mob("Innoruuk's Chosen", 'Plane of Hate'), mob('Innoruuk`s Chosen', 'Plane of Hate')], SOURCES)
  assert.equal(hate.mobs.filter((m) => m.name.toLowerCase().startsWith('innoruuk')).length, 1)
})

test('a hidden or pinned list saved with the old backtick key still matches the folded row key', () => {
  const n = normalizeZoneLootConfig({ hidden: ['innoruuk`s chosen', "innoruuk's chosen"], pins: ['garzicor`s wraith'] })
  assert.deepEqual(n.hidden, ["innoruuk's chosen"])
  assert.deepEqual(n.pins, ["garzicor's wraith"])
})
