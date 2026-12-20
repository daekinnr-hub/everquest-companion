// EVERY PLAYER'S PETS ON THAT PLAYER'S LINE, and the "Split pets" toggle (owner, 2026-12-14:
// "automatically roll all pets owned by a player up into 1, with an option/button/toggle to split pets
// to separate lines"; requirements/meter-pet-split.md).
//
// What is worth pinning:
//   * ONE LINE PER PLAYER under "Inside its owner's bar" (the default): your pets inside your bar, a
//     group mate's inside theirs, figures summed from identities, nothing counted twice or lost.
//   * A PET WITH NO OWNER ROW keeps its own line: unbound, owner unknown, or an owner who dealt
//     nothing or was scoped out.
//   * THE DRILL: an owner's breakdown lists its pets as line items; a pet opened from there has the
//     owner as its parent; the headline over it is the owner and pets together.
//   * TIME RULES: the merged line's DPS follows the meter's DPS mode as any row does (Fight: the
//     combined damage over the one fight clock; Active: own-clock rates added, as "You + pet" always
//     was; Both: both figures summed).
//   * THE GROUP SCOPE: scope first (owner and pet both kept or both dropped, by the charmer's key),
//     then the fold.
//   * THE TOGGLE: a view of the one layout key; off is nested, on brings back the split layout last
//     shown (With its owner when none).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cat, skill, source, PET, YOU } from './combatMeterFixture.mts'
import { foldPetsIntoMasters, masterOfPet, petGroupRows, petsByMaster, summedFigures } from '../src/shared/combatPetGroups'
import { dpsClock, type DpsClock } from '../src/shared/meterDpsMode'
import { groupedPanel, meterPanel, panelRate, panelTotals, type MeterPanel } from '../src/renderer/src/features/combat/petRows'
import { scopeSources } from '../src/renderer/src/features/combat/meterScope'
import { petsSplit, readPetLayout, readSplitLayout, toggledLayout, type PetLayout } from '../src/renderer/src/features/combat/combatPrefs'
import type { RosterSnap } from '../src/shared/roster'
import type { SourceView } from '../src/shared/combat'

/** A row as the engine sends it: `dps` over its OWN clock of `ownSec` seconds (60, the fixture fight). */
function dealt(id: string, name: string, kind: SourceView['kind'], dmg: { total: number; ownSec?: number }): SourceView {
  const { total, ownSec = 60 } = dmg
  const s = source(id, name, kind, [cat('melee', [skill('Melee', { total, hits: 10, max: total, misses: 2 })])])
  return { ...s, dps: total / ownSec }
}

const BOB = dealt('member:bob', 'Bob', 'member', { total: 4000 })
const ZOB = dealt('allypet:bob:zobaner', 'Pet (Zobaner) - Bob', 'allyPet', { total: 2000, ownSec: 30 })
const ZOB2 = dealt('allypet:bob:kabn', 'Pet (Kabn) - Bob (guessed)', 'allyPet', { total: 1500, ownSec: 20 })
const KYLE = dealt('member:kyle', 'Kyle', 'member', { total: 5000 })
const TOM = dealt('member:tom', 'Tom', 'other', { total: 3000 })
const TOMS = dealt('allypet:tom:garn', 'Pet (Garn) - Tom', 'allyPet', { total: 900, ownSec: 15 })
const STRAY = dealt('allypet:nobody:wolf', 'Pet (a wolf) - Nobody', 'allyPet', { total: 500 })
const LOST = dealt('member:xabantik', 'Pet (Xabantik) - owner unknown', 'other', { total: 900 })

const FIGHT = [PET, YOU, KYLE, BOB, ZOB, ZOB2, TOM, TOMS, STRAY, LOST]

function level1(p: MeterPanel): SourceView[] {
  assert.equal(p.level, 1)
  return p.level === 1 ? p.sources : []
}

function total(rows: readonly SourceView[]): number {
  return rows.reduce((n, r) => n + r.total, 0)
}

function close(a: number, b: number, what = ''): void {
  assert.ok(Math.abs(a - b) < 1e-9, `${what} ${String(a)} vs ${String(b)}`)
}

function clockFor(mode: DpsClock['mode'], sec: number, rows: SourceView[]): DpsClock {
  const outTotal = total(rows)
  return dpsClock(mode, { outTotal, outDps: outTotal / sec, durationSec: sec }, 'out')
}

test('Inside its owner\'s bar: one line per player, each player\'s pets inside, nothing counted twice', () => {
  const rows = level1(meterPanel(FIGHT, true, null))
  assert.deepEqual(rows.map((r) => r.id).sort(), ['allypet:nobody:wolf', 'member:bob', 'member:kyle', 'member:tom', 'member:xabantik', 'you'])
  const byId = new Map(rows.map((r) => [r.id, r]))
  assert.equal(byId.get('you')?.total, YOU.total + PET.total)
  assert.equal(byId.get('member:bob')?.total, BOB.total + ZOB.total + ZOB2.total)
  assert.equal(byId.get('member:tom')?.total, TOM.total + TOMS.total, "an 'other' player's pet rides inside their bar too")
  assert.deepEqual({ ...byId.get('member:kyle'), pct: KYLE.pct }, KYLE, 'a player with no pet keeps the engine row (only the bar width re-based)')
  // The owner keeps its own name and kind: the line is the player's.
  assert.equal(byId.get('member:bob')?.name, 'Bob')
  assert.equal(byId.get('member:bob')?.kind, 'member')
  assert.equal(total(rows), total(FIGHT), 'the fight total, conserved')
  // Split again ("With its owner"), the same pets sit under the same owners and the totals agree.
  const groups = petGroupRows(level1(meterPanel(FIGHT, false, null)))
  for (const g of groups) assert.equal(g.total, rows.find((r) => r.id === g.id)?.total, g.id)
})

test('the merged line\'s counters are summed from identities, the percentages re-derived', () => {
  const bob = foldPetsIntoMasters([BOB, ZOB, ZOB2]).find((r) => r.id === 'member:bob')
  assert.ok(bob)
  const all = [BOB, ZOB, ZOB2]
  const hits = all.reduce((n, s) => n + s.hits, 0)
  const misses = all.reduce((n, s) => n + s.misses, 0)
  assert.equal(bob.hits, hits)
  assert.equal(bob.misses, misses)
  close(bob.hitPct, (hits / (hits + misses)) * 100, 'hitPct')
  assert.deepEqual(bob.skills, BOB.skills, "the owner's own lanes stay the owner's")
  assert.deepEqual({ ...bob }, { ...BOB, ...summedFigures(all), pct: bob.pct }, 'the fold is the owner row with summedFigures')
})

test('a pet with no owner row keeps its own line: unbound, owner unknown, or its owner dealt nothing', () => {
  assert.equal(foldPetsIntoMasters([YOU, STRAY, LOST]).length, 3)
  const noBob = level1(meterPanel([YOU, ZOB, KYLE], true, null))
  assert.ok(noBob.some((r) => r.id === ZOB.id), 'Bob dealt nothing: his pet stays a row of its own')
  const nothing = [KYLE, LOST]
  assert.equal(foldPetsIntoMasters(nothing), nothing, 'nothing to fold: the same array')
})

test('opened, an owner\'s bar lists its pets; a pet opened from there goes Back to the owner', () => {
  const bob = meterPanel(FIGHT, true, { entityId: 'member:bob' })
  assert.equal(bob.level, 2)
  if (bob.level !== 2) return
  assert.deepEqual(bob.pets.map((p) => p.id), [ZOB.id, ZOB2.id])
  assert.deepEqual(bob.rows.filter((r) => r.kind === 'pet').map((r) => (r.kind === 'pet' ? r.pet.id : '')).sort(), [ZOB2.id, ZOB.id].sort())
  assert.equal(panelTotals(bob, 1, 1).total, BOB.total + ZOB.total + ZOB2.total)
  close(panelRate(bob, 0), BOB.dps + ZOB.dps + ZOB2.dps, 'the drill headline is the bar it opened')
  const zob = meterPanel(FIGHT, true, { entityId: ZOB.id })
  assert.equal(zob.level === 2 && zob.parent?.id, 'member:bob')
  // Split, nothing nests and a pet has no parent.
  const apart = meterPanel(FIGHT, false, { entityId: 'member:bob' })
  assert.equal(apart.level === 2 && apart.pets.length, 0)
  const zobApart = meterPanel(FIGHT, false, { entityId: ZOB.id })
  assert.equal(zobApart.level === 2 && zobApart.parent, null)
  // Kyle owns nothing: his breakdown is his lanes alone.
  const kyle = meterPanel(FIGHT, true, { entityId: 'member:kyle' })
  assert.equal(kyle.level === 2 && kyle.pets.length, 0)
})

test('time rules: the merged line follows the DPS mode as any row does', () => {
  const list = [YOU, PET, BOB, ZOB]
  // Fight: every row over the one fight clock, so the merged line is its combined damage over it,
  // the same rule as a player's own row, and the rows add up to the headline.
  const fight = level1(meterPanel(list, true, null, { clock: clockFor('fight', 50, list) }))
  const bob = fight.find((r) => r.id === 'member:bob')
  assert.ok(bob)
  close(bob.dps, (BOB.total + ZOB.total) / 50, 'Fight')
  close(fight.reduce((n, r) => n + r.dps, 0), total(list) / 50, 'Fight rows sum to the headline')
  // Active: the own-clock rates added, as "You + pet" always was (review queue item A kept there).
  const active = level1(meterPanel(list, true, null, { clock: clockFor('active', 50, list) }))
  close(active.find((r) => r.id === 'member:bob')?.dps ?? 0, BOB.dps + ZOB.dps, 'Active')
  // Both: the fight figure ranks; the own-clock figures summed beside it.
  const both = level1(meterPanel(list, true, null, { clock: clockFor('both', 50, list) }))
  const b = both.find((r) => r.id === 'member:bob')
  close(b?.dps ?? 0, (BOB.total + ZOB.total) / 50, 'Both fight')
  close(b?.activeDps ?? 0, BOB.dps + ZOB.dps, 'Both active')
})

test('the Group scope filters first, owner and pet together, then the fold', () => {
  const onlyBob = { members: [{ key: 'bob', name: 'Bob', source: 'joined', sinceTs: 0, lastConfirmedTs: 0, stale: false }], seen: true, lastSignalTs: 0 } as unknown as RosterSnap
  const scoped = scopeSources(FIGHT, 'group', onlyBob)
  assert.ok(scoped.some((r) => r.id === ZOB.id) && scoped.some((r) => r.id === 'member:bob'))
  assert.ok(!scoped.some((r) => r.id === TOMS.id || r.id === 'member:tom'), 'Tom and his pet both out')
  const rows = level1(meterPanel(scoped, true, null))
  assert.deepEqual(rows.map((r) => r.id).sort(), ['member:bob', 'you'])
  assert.equal(total(rows), total(scoped))
  // You scope: you and your pets, one line.
  const you = level1(meterPanel(scopeSources(FIGHT, 'you', onlyBob), true, null))
  assert.deepEqual(you.map((r) => [r.id, r.total]), [['you', YOU.total + PET.total]])
})

test('petsByMaster and masterOfPet: the pairs the fold and "With its owner" share', () => {
  const owned = petsByMaster(FIGHT)
  assert.deepEqual([...owned.keys()].sort(), ['member:bob', 'member:tom', 'you'])
  assert.equal(masterOfPet(owned, ZOB2.id), 'member:bob')
  assert.equal(masterOfPet(owned, STRAY.id), null)
  assert.equal(masterOfPet(owned, 'member:bob'), null)
})

test('the Split pets toggle: a view of the one layout key, off is every pet inside its owner\'s bar', () => {
  assert.equal(readPetLayout(null, null), 'nested', 'a fresh install: pets inside their owner\'s bar')
  assert.equal(petsSplit('nested'), false)
  assert.equal(petsSplit('separate'), true)
  assert.equal(petsSplit('grouped'), true)
  // On from merged: the split layout last shown, With its owner when none or unreadable.
  assert.equal(toggledLayout('nested', null), 'grouped')
  assert.equal(toggledLayout('nested', 'junk'), 'grouped')
  assert.equal(toggledLayout('nested', 'separate'), 'separate')
  assert.equal(toggledLayout('nested', 'grouped'), 'grouped')
  // Off from either split layout.
  for (const l of ['separate', 'grouped'] as PetLayout[]) assert.equal(toggledLayout(l, null), 'nested', l)
  assert.equal(readSplitLayout('nested'), 'grouped', 'nested is never a split layout')
})

test('the toggle and the three surfaces read one layout: split draws the same rows With its owner does', () => {
  const merged = level1(meterPanel(FIGHT, !petsSplit('nested'), null))
  const split = groupedPanel(meterPanel(FIGHT, !petsSplit('grouped'), null), true)
  assert.equal(split.level === 1 && split.groups?.length, merged.length, 'one group per merged line')
})
