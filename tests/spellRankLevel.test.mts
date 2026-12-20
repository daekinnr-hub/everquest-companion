// A SPELL'S UPGRADES LOWER THE LEVEL IT NEEDS (src/shared/spellRankLevel.ts), from Rulers of Kunark.
//
// THE CLAIM UNDER TEST: a spell or discipline stated at level L needs max(1, L - floor(rank / 2)) for a
// player holding it at `rank` (no date flag since 2026-12-08). The unlock dataset is lowered once, keeping the stated level beside the
// lowered one, and is the same object when nothing moves. Rung order reads the stated level.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { LevelUnlockData, UnlockSpell } from '../src/shared/levelUnlocks'
import { unlocksAtLevel } from '../src/shared/levelUnlocks'
import type { ObservedSpellRanksSnap } from '../src/shared/spellRanks'
import {
  effectiveSpellLevel,
  gainPair,
  lowestGain,
  rankLoweredPairs,
  rankLoweredUnlocks,
  rankedUnlocks,
  spellLevelWords,
  withBaseLevels
} from '../src/shared/spellRankLevel'
import { supersededKeys } from '../src/shared/spellRungs'
import { ownedBy } from '../src/shared/bestSpells'
import { PET_FAMILIES, ownTierNeeds, petTierAt } from '../src/shared/pets/petFacts'

test('every 2 ranks take one level off: 0 and 1 nothing, 10 and 11 five', () => {
  const want: [number, number][] = [
    [0, 55],
    [1, 55],
    [2, 54],
    [9, 51],
    [10, 50],
    [11, 50]
  ]
  for (const [rank, level] of want) {
    assert.equal(effectiveSpellLevel(55, rank), level, `rank ${String(rank)}`)
  }
})

test('the level never goes below 1', () => {
  assert.equal(effectiveSpellLevel(3, 10), 1)
  assert.equal(effectiveSpellLevel(1, 2), 1)
  assert.equal(effectiveSpellLevel(5, 11), 1)
  assert.equal(effectiveSpellLevel(6, 10), 1)
  assert.equal(effectiveSpellLevel(7, 10), 2)
})

test('a bad rank reads as no upgrade, and a rank past +11 takes no more than +11 does', () => {
  assert.equal(effectiveSpellLevel(40, Number.NaN), 40)
  assert.equal(effectiveSpellLevel(40, -4), 40)
  assert.equal(effectiveSpellLevel(40, 30), 35)
})

test('a lowered level prints as the game prints it, the stated level first', () => {
  assert.equal(spellLevelWords({ level: 50, baseLevel: 55 }), '55 (50)')
  assert.equal(spellLevelWords({ level: 55 }), '55')
})

function spell(name: string, at: { cls: string; level: number }[], extra: Partial<UnlockSpell> = {}): UnlockSpell {
  return { name, at, ...extra } as UnlockSpell
}

const DATA: LevelUnlockData = {
  spells: [
    spell('Shiftless Deeds', [{ cls: 'ENC', level: 44 }, { cls: 'BRD', level: 50 }]),
    spell('Tashania', [{ cls: 'ENC', level: 41 }]),
    spell('Clarity', [{ cls: 'ENC', level: 29 }])
  ],
  skills: {
    MNK: [
      { name: 'Stonestance Discipline', level: 51, kind: 'disc' },
      { name: 'Kick', level: 1, kind: 'skill' }
    ]
  }
}

const RANKS: Record<string, number> = { 'Shiftless Deeds': 10, Clarity: 1, 'Stonestance Discipline': 4, Kick: 10 }
const rankOf = (name: string): number => RANKS[name] ?? 0

test('an upgraded spell is lowered for every class and keeps its stated level', () => {
  const out = rankLoweredUnlocks(DATA, rankOf)
  assert.notEqual(out, DATA)
  assert.deepEqual(out.spells[0].at, [
    { cls: 'ENC', level: 39, baseLevel: 44 },
    { cls: 'BRD', level: 45, baseLevel: 50 }
  ])
  // Unknown rank (Tashania) and rank 1 (Clarity) are the same rows.
  assert.equal(out.spells[1], DATA.spells[1])
  assert.equal(out.spells[2], DATA.spells[2])
})

test('a discipline is lowered by its rank; a plain skill is not an upgraded spell', () => {
  const out = rankLoweredUnlocks(DATA, rankOf)
  assert.deepEqual(out.skills.MNK?.[0], { name: 'Stonestance Discipline', level: 49, kind: 'disc', baseLevel: 51 })
  assert.equal(out.skills.MNK?.[1], DATA.skills.MNK?.[1])
})

test('no upgraded spell means the same dataset', () => {
  assert.equal(rankLoweredUnlocks(DATA, () => 0), DATA)
})

test('the observed-rank snapshot is read by the spell, rank suffix or not, and kept per input', () => {
  const ranks: ObservedSpellRanksSnap = {
    'shiftless deeds': { key: 'shiftless deeds', name: 'Shiftless Deeds', rank: 9, merges: 1, firstAt: 0, lastAt: 0 }
  }
  const out = rankedUnlocks(DATA, ranks)
  assert.deepEqual(
    out.spells[0].at.map((p) => p.level),
    [40, 46]
  )
  assert.equal(rankedUnlocks(DATA, ranks), out, 'the same object while nothing moves')
  assert.equal(rankedUnlocks(DATA, null), DATA)
})

test('a lowered spell is new, and owned, at the lowered level', () => {
  const out = rankLoweredUnlocks(DATA, rankOf)
  const at39 = unlocksAtLevel(out, { resolved: ['ENC'], candidates: [], ambiguous: false }, 39)
  assert.deepEqual(
    at39.spells.map((r) => r.name),
    ['Shiftless Deeds']
  )
  assert.equal(unlocksAtLevel(DATA, { resolved: ['ENC'], candidates: [], ambiguous: false }, 39).spells.length, 0)
  // Owned from 39; the row still states 44 (a worn focus's Limit Max Level reads the spell's own level).
  assert.deepEqual(ownedBy(out.spells[0], new Set(['ENC']), 40), { classes: ['ENC'], gainedAt: 44, loweredAt: 39 })
  assert.deepEqual(ownedBy(DATA.spells[0], new Set(['ENC']), 44), { classes: ['ENC'], gainedAt: 44 })
  assert.equal(ownedBy(DATA.spells[0], new Set(['ENC']), 40), null)
})

test('a group-mate reads the stated levels: the log shows your ranks, not theirs', () => {
  const out = rankLoweredUnlocks(DATA, rankOf)
  const back = withBaseLevels(out.spells)
  assert.deepEqual(back[0].at, DATA.spells[0].at)
  assert.equal(back[1], out.spells[1])
  assert.equal(withBaseLevels(DATA.spells), DATA.spells)
})

test('rung order reads the stated level: a +10 lower rung does not outrank the rung above it', () => {
  const line = [
    spell('Rung A', [{ cls: 'ENC', level: 49 }], { line: 'Test line' }),
    spell('Rung B', [{ cls: 'ENC', level: 52 }], { line: 'Test line' })
  ]
  // Rung B at +10 needs 47: castable at 49 and the top rung, so A is behind it, not the other way.
  const lowered = rankLoweredUnlocks({ spells: line, skills: {} }, (n) => (n === 'Rung B' ? 10 : 0)).spells
  const keys = supersededKeys(lowered, ['ENC'], 49)
  assert.ok(keys.has('Rung A|ENC'))
  assert.ok(!keys.has('Rung B|ENC'))
  // Unranked, B is not castable at 49, so A stands.
  assert.equal(supersededKeys(line, ['ENC'], 49).size, 0)
})

test('a row prints the stated level and, once lowered, the level the player needs', () => {
  assert.deepEqual(lowestGain([{ level: 50, baseLevel: 55 }, { level: 52 }]), { gainedAt: 52, loweredAt: 50 })
  assert.deepEqual(lowestGain([{ level: 30 }, { level: 24 }]), { gainedAt: 24 })
  assert.deepEqual(lowestGain([]), { gainedAt: 0 })
  assert.equal(spellLevelWords(gainPair({ gainedAt: 55, loweredAt: 50 })), '55 (50)')
  assert.equal(spellLevelWords(gainPair({ gainedAt: 24 })), '24')
})

test('one spell read on its own (the spell page, the hover card) lowers the same way and keeps its fields', () => {
  const pairs = [{ cls: 'SHD', level: 55, yours: true }]
  assert.deepEqual(rankLoweredPairs(pairs, 10), [{ cls: 'SHD', level: 50, yours: true, baseLevel: 55 }])
  assert.equal(rankLoweredPairs(pairs, 1), pairs)
})

test('a pet summon your rank lowered is the tier your level casts', () => {
  const family = PET_FAMILIES.find((f) => f.tiers.length > 1)
  assert.ok(family !== undefined)
  const [first, second] = family.tiers
  // One level under the second tier: the first tier, unless a +10 of the second brings it in reach.
  const level = second.at - 1
  const rankOf = (spell: string): number | undefined => (spell === second.spell ? 10 : undefined)
  assert.equal(petTierAt(family, level), first)
  assert.equal(petTierAt(family, level, ownTierNeeds(rankOf)), second)
})
