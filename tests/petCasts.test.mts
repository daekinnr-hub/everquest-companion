// The pet you run, from your own summon casts (engine `pet_summons.rs`, character `petSpells`), not
// from the log's level: the log's level is the loadout's LOWEST class (BRANCH_NOTES "Pets tab").
// Malkil's log, 2026-12-05: a magician running air pets, at Greater Conjuration ranks while the log
// stated 17 to 30. Synthetic casts below.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newestPetCasts, petCastOf } from '../src/shared/pets/petFacts'
import { defaultPetTypes, petSetup } from '../src/shared/pets/petSetup'

const at = (name: string, ts: number) => ({ name, ts })
const noRank = (): undefined => undefined

test('A CAST LINE NAMES THE PET, ITS TIER AND ITS RANK', () => {
  const air = petCastOf(at('Greater Conjuration: Air X', 1))
  assert.equal(air?.family.id, 'magAir')
  assert.equal(air?.tier.spell, 'Greater Conjuration: Air')
  assert.equal(air?.rank, 10)
  assert.equal(petCastOf(at('Lesser Summoning: Air', 1))?.rank, 0, 'no tail, no rank')
  const monster = petCastOf(at('Monster Summoning II', 1))
  assert.equal(monster?.tier.spell, 'Monster Summoning II', 'a numeral in the name is no rank')
  assert.equal(monster?.rank, 0)
  const warder = petCastOf(at('Wild Spirit I', 1))
  assert.equal(warder?.family.id, 'bst')
  assert.equal(warder?.rank, 1)
  assert.equal(petCastOf(at('Burnout III', 1)), null, 'not a pet spell')
  assert.equal(petCastOf(at('Leering Corpse', 1), ['RNG', 'SHD'])?.family.id, 'shd', 'the shared name goes to the class you have')
  assert.equal(petCastOf(at('Leering Corpse', 1), ['NEC'])?.family.id, 'nec')
})

test('THE NEWEST SUMMON OF EACH FAMILY WINS: AFTER A REINCARNATION THE LOW TIER IS THE PET', () => {
  const casts = [at('Elementalkin: Air', 30), at('Frenzied Spirit X', 20), at('Greater Conjuration: Air X', 10)]
  const seen = newestPetCasts(casts)
  assert.equal(seen.get('magAir')?.tier.spell, 'Elementalkin: Air')
  assert.equal(seen.get('shm')?.rank, 10)
  assert.equal(seen.size, 2)
})

test('THE MAGICIAN DEFAULT IS THE ELEMENT YOU SUMMON, NOT A LEVEL GUESS', () => {
  assert.deepEqual(defaultPetTypes(['WIZ', 'MAG', 'DRU'], 27, [at('Lesser Summoning: Air', 5)]), ['magAir'])
  assert.deepEqual(defaultPetTypes(['WIZ', 'MAG', 'DRU'], 27), ['magWater'], 'no summon seen: water below 46')
  assert.deepEqual(defaultPetTypes(['MAG'], 50, [at('Frenzied Spirit X', 9), at('Greater Conjuration: Earth IX', 5)]), ['magEarth'], 'the newest MAGICIAN summon, a shaman one aside')
  assert.deepEqual(defaultPetTypes(['MAG', 'NEC'], 40, [at('Conjuration: Air', 1)]), ['magAir', 'nec'])
})

test('A SUMMON SETS THE TIER, RANK AND LEVEL WHEN THE LOG STATES A LOWER CLASS', () => {
  const casts = [at('Frenzied Spirit X', 1)]
  const before = petSetup(['shm'], ['WAR', 'MNK', 'SHM'], 23, noRank)
  assert.equal(before.pets[0].tier.spell, 'Companion Spirit', 'the level rule alone: a level 23 guess')
  const s = petSetup(['shm'], ['WAR', 'MNK', 'SHM'], 23, { rankOf: noRank, casts })
  const p = s.pets[0]
  assert.equal(p.tier.spell, 'Frenzied Spirit')
  assert.equal(p.rank, 10)
  assert.equal(p.rankSeen, true)
  assert.equal(p.castAt, 1)
  assert.equal(p.level, 40, "capped at your level, never below the spell's own: the log's 23 is another class, and Frenzied Spirit (45) at X is cast at 40")
  assert.equal(s.ctx.baseHit, 40, 'fist 20 x (1 + 10/10)')
  assert.equal(s.ctx.dw, 0.55)
  assert.equal(petSetup(['shm'], ['WAR', 'MNK', 'SHM'], 50, { rankOf: noRank, casts }).pets[0].level, 46, 'at 50: 36 + 10')
})

test('AN UNRANKED SUMMON IS SEEN AT RANK 0, SO "RANK NOT SEEN" GOES', () => {
  const s = petSetup(['magAir'], ['WIZ', 'MAG', 'DRU'], 27, { rankOf: noRank, casts: [at('Lesser Summoning: Air', 1)] })
  const p = s.pets[0]
  assert.equal(p.tier.spell, 'Lesser Summoning: Air', 'what was cast, not the level-27 tier')
  assert.equal(p.rank, 0)
  assert.equal(p.rankSeen, true)
  assert.equal(p.level, 20)
  assert.equal(s.ctx.baseHit, 11)
  assert.equal(s.ctx.dw, 0.24)
  const none = petSetup(['magAir'], ['WIZ', 'MAG', 'DRU'], 27, noRank)
  assert.equal(none.pets[0].tier.spell, 'Summoning: Air', 'no summon seen: the level rule')
  assert.equal(none.pets[0].rankSeen, false)
})
