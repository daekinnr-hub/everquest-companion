// The magician's epic pet, Manifest Elements (petFacts `magEpic`). Files: spells_us.txt id 1936, a
// Magician spell at level 50; the cached Magician Epic Quest page gives its scroll with the Orb of
// Mastery. Player report via the owner, 2026-12-09: Warrior, Monk and Rogue at once; level 49 at rank
// 0, one more per rank, never above the caster (cap 55). Its damage, delay and dual wield are unknown.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { petBackstab, petBaseHit, petCastOf, petFamily, petLevelOf } from '../src/shared/pets/petFacts'
import { petFactRows } from '../src/shared/pets/petRules'
import { petSetup } from '../src/shared/pets/petSetup'
import { effectiveSpellLevel } from '../src/shared/spellRankLevel'

const epic = petFamily('magEpic')
const noRank = (): undefined => undefined

test('THE EPIC PET IS A MAGICIAN SPELL AT 50, A THREE-CLASS PET, ITS STATS UNKNOWN', () => {
  assert.ok(epic)
  assert.equal(epic.who, 'MAG')
  assert.deepEqual(epic.pair, ['WAR', 'MNK', 'ROG'])
  assert.equal(epic.tiers.length, 1)
  const tier = epic.tiers[0]
  assert.equal(tier.spell, 'Manifest Elements')
  assert.equal(tier.at, 50)
  assert.equal(tier.petLevel, 49)
  assert.equal(tier.dmg, null)
  assert.equal(tier.delay, null)
  assert.equal(tier.dw, null)
  assert.equal(petBaseHit(tier, 10), null, 'no base, no fist')
  assert.ok(petBackstab(epic) > 0, 'Rogue is one of its classes')
  assert.match(epic.from ?? '', /Epic Quest/)
})

test('PET LEVEL = MIN(49 + RANK, CASTER LEVEL, 55)', () => {
  assert.ok(epic)
  const tier = epic.tiers[0]
  assert.equal(petLevelOf(tier, 0, 50), 49)
  assert.equal(petLevelOf(tier, 4, 55), 53)
  assert.equal(petLevelOf(tier, 10, 55), 55, 'rank 10 would be 59: the level cap holds it')
  assert.equal(petLevelOf(tier, 10, 52), 52, 'never above the caster')
  assert.equal(petLevelOf(tier, 10, null), 55, 'caster unknown: still never above the cap')
})

test('RANK X IS CAST AT 45, AND THE PET THEN SUMMONS AT 45', () => {
  assert.ok(epic)
  assert.equal(effectiveSpellLevel(epic.tiers[0].at, 10), 45, '50 - floor(10 / 2)')
  const cast = petCastOf({ name: 'Manifest Elements X', ts: 1 })
  assert.equal(cast?.family.id, 'magEpic')
  assert.equal(cast?.rank, 10)
  // A level 45 magician who cast it: the summon's cap is its lowered cast level, 45.
  const s = petSetup(['magEpic'], ['MAG'], 45, { rankOf: noRank, casts: [{ name: 'Manifest Elements X', ts: 1 }] })
  assert.equal(s.pets[0].level, 45)
  assert.equal(s.pets[0].rank, 10)
})

test('AN UNKNOWN FIST NEITHER COUNTS NOR DRAGS THE OTHER PETS DOWN', () => {
  const water = petSetup(['magWater'], ['MAG'], 50, noRank)
  const both = petSetup(['magWater', 'magEpic'], ['MAG'], 50, noRank)
  assert.equal(both.ctx.baseHit, water.ctx.baseHit, 'the fist is the water pet\'s alone')
  assert.equal(both.ctx.dw, water.ctx.dw)
  assert.equal(both.ctx.backstab?.fist, water.ctx.backstab?.fist, 'the backstab fist is the known one')
  const alone = petSetup(['magEpic'], ['MAG'], 50, noRank)
  assert.equal(alone.ctx.baseHit, 0, 'no known fist: the weapon is judged alone')
  assert.equal(alone.ctx.backstab, undefined, 'a gain over an unknown fist is not judged')
  assert.deepEqual(alone.rule.pairs, [['WAR', 'MNK', 'ROG']], 'it can wear what any of its three classes wears')
})

test('THE FACTS TABLE CARRIES THE EPIC ROW WITH UNKNOWN DAMAGE', () => {
  const rows = petFactRows({ mine: ['MAG'], level: 55, rank: 10, rankOf: noRank })
  const row = rows.find((r) => r.family.id === 'magEpic')
  assert.ok(row)
  assert.equal(row.petLevel, 55)
  assert.equal(row.damage, null)
  assert.equal(row.dw, null)
  assert.equal(row.dualsYet, 'unknown')
})

test('THE PROC SCALE LEAVES AN UNKNOWN DELAY OUT OF THE AVERAGE', async () => {
  const { procScale } = await import('../src/shared/pets/petProcWorth')
  const ctx = { baseHit: 20, dw: 0, cleave: 0 }
  assert.equal(procScale(50, ctx, [28, null], []).hitPerSec, procScale(50, ctx, [28], []).hitPerSec)
})
