// The Loot tab's Dropped by drop chance (loot/useItemDropChance.ts). Two rules, each found by the 2026-12-13 app
// review with concrete inputs:
//   1. Both sides over the same span: K is the kills module's whole record (no per-kill times to cut), so the
//      drops must be the item's whole record too, not the Loot tab's timeslice.
//   2. Corpses, not lines: two copies off one corpse are one kill that dropped it (moteDropTiers.dropChance).
// The pure joins are run for real; the wiring that hands the whole record over is read from source, as
// tabLine.test.mts does for its views.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { KillsSnap } from '../src/shared/kills'
import type { LootEvent } from '../src/shared/types'
import { dropChanceOf, dropsBySourceOf, killsByMobKey, mobKillsOf } from '../src/renderer/src/features/loot/useItemDropChance'

const HOUR = 3_600_000
const NOW = Date.UTC(2026, 11, 13, 20)
const MOB = 'a decaying skeleton'

function kills(count: number): KillsSnap {
  const info = { count, bestTier: -1, firstTs: 0, lastTs: NOW, credited: count, display: MOB, tiers: {} }
  return { mobs: { [MOB]: info } } as unknown as KillsSnap
}

function chips(n: number, from: number, step: number): LootEvent[] {
  return Array.from({ length: n }, (_, i) => ({ ts: from + i * step, item: 'Bone Chips', source: MOB, zone: 'Befallen' }))
}

test('the chance over the whole record reads the real rate; a slice of the drops over all kills would not', () => {
  // 400 kills of all time and Bone Chips from 200 of them; the last hour: 20 kills, 10 drops
  const old = chips(190, NOW - 30 * 24 * HOUR, 60_000)
  const lastHour = chips(10, NOW - HOUR + 1_000, 60_000)
  const whole = [...old, ...lastHour]
  const byKey = killsByMobKey(kills(400))
  const right = dropChanceOf('Bone Chips', dropsBySourceOf(whole), byKey)(MOB)
  assert.deepEqual(right, { n: 200, k: 400, p: 0.5 })
  // what the pane showed under "Last hour": the slice's 10 drops over all 400 kills
  const sliced = dropChanceOf('Bone Chips', dropsBySourceOf(lastHour), byKey)(MOB)
  assert.equal(sliced?.p, 10 / 400, 'the pure join itself is span-blind: the caller must give it the whole record')
})

test('two copies off one corpse are one drop', () => {
  // 10 kills: 3 corpses held two Rusty Daggers (two lines in the same second), 2 held one
  const at = (i: number): number => NOW - i * 120_000
  const dagger = (ts: number): LootEvent => ({ ts, item: 'Rusty Dagger', source: MOB, zone: 'Befallen' })
  const looted = [at(1), at(1), at(2), at(2), at(3), at(3), at(4), at(5)].map(dagger)
  const c = dropChanceOf('Rusty Dagger', dropsBySourceOf(looted), killsByMobKey(kills(10)))(MOB)
  assert.deepEqual(c, { n: 5, k: 10, p: 0.5 })
})

test('a destroyed copy is no drop, and a line with no mob joins nothing', () => {
  const looted: LootEvent[] = [
    { ts: NOW, item: 'Bone Chips', source: MOB, zone: 'Befallen' },
    { ts: NOW + 1_000, item: 'Bone Chips', source: MOB, zone: 'Befallen', disposition: 'destroyed' },
    { ts: NOW + 2_000, item: 'Bone Chips', zone: 'Befallen' }
  ]
  assert.deepEqual(dropsBySourceOf(looted).get(MOB), [{ ts: NOW, zone: 'Befallen' }])
})

test('a mob only the wiki names: killed, never killed, or killed only where a mote tier never drops', () => {
  const byKey = killsByMobKey({ mobs: { 'a test ghast': { count: 5, display: 'a test ghast', zones: { Befallen: 5 } } } } as unknown as KillsSnap)
  assert.equal(mobKillsOf('Test Gem', byKey)('test ghast'), 5, 'the page may leave out the article')
  assert.equal(mobKillsOf('Test Gem', byKey)('a test rat'), 0)
  assert.equal(mobKillsOf('Mote of Major Potential', byKey)('a test ghast'), undefined, 'five open world kills are not "not killed yet"')
})

test('WIRING: the Loot tab hands the drill-down the whole ledger for the chance, and the body uses it', () => {
  const view = readFileSync('src/renderer/src/features/loot/LootView.tsx', 'utf8')
  assert.match(view, /const itemHistory = lootOf\(history, item\)/, 'the item\'s whole record is cut from the unsliced ledger')
  assert.match(view, /\(whole \? itemHistory : sliceLedger\(itemHistory, slice, ledgerSpan\(itemHistory\)\)\)[\s\S]*events=\{cut\}/, 'the counts read the slice, by the shared rule')
  assert.match(view, /chanceEvents=\{whole \? undefined : itemHistory\}/, 'LootView no longer passes the whole record for the chance')
  assert.match(view, /events: sliced, history, slice/, 'the takeover lost the whole ledger')
  const pane = readFileSync('src/renderer/src/features/loot/ItemDetailPane.tsx', 'utf8')
  assert.match(pane, /chanceEvents=\{chanceEvents\}/, 'the pane drops chanceEvents')
  const body = readFileSync('src/renderer/src/features/loot/ItemDetailDialog.tsx', 'utf8')
  assert.match(body, /useItemDropChance\(item, chanceEvents \?\? looted\)/, 'the body feeds the chance its sliced rows again')
})
