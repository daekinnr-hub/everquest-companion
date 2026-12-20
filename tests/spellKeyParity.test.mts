// THE ONE SPELL KEY (2026-11-30, fork #13 duplicates cleanup) — src/shared/spellKey.ts `spellCanonKey`.
//
// Until that day the tree had five TypeScript copies of the spell key and the engine two, and they
// disagreed on apostrophes and on the case of the rank word: `O`Keil's Radiation` keyed
// `o`keil's radiation` in the engine and `okeils radiation` here, 191 catalog names in all. This
// file holds the pieces together:
//
//   K1 the shared fixture (`tests/fixtures/spell-key-parity.json`), which the engine's `names.rs`
//      test reads too, so the two languages give the same key for every name in it;
//   K2 every TypeScript alias of the key is the key;
//   K3 what an older build PERSISTED under its own key still lands on the new one when read back
//      (resist ledger rows, buff allow-list choices, alert suggestion ids), and an engine snapshot
//      needs no re-keying any more;
//   K4 the one numeral table;
//   K5 which catalog row keeps a key two spellings now share;
//   K6 which spell and upgrade a cast or merge names (`spellUpgrade`, 2026-12-06), from the same
//      fixture's `upgrades`, and the observed-rank reads that key by it.
//
// Pure: no Electron, never skips.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  RANK_NUMERALS,
  RANK_TAIL_RE,
  rankOfNumeral,
  spellCanonKey,
  spellRank,
  spellUpgrade,
  spellUpgradeMerged,
  stripRankTail,
  type SpellUpgrade
} from '../src/shared/spellKey'
import { parseSpellRank, romanRank, spellLineKey } from '../src/shared/spellLines'
import { timerNameBase, timerNameKey, rowRankLabel } from '../src/shared/buffTimers'
import { normalizeBuffAllowPrefs, buffAllowAllowed } from '../src/shared/buffAllow'
import { normalizeObservedRanks, observedRankRow, type ObservedSpellRanksSnap } from '../src/shared/spellRanks'
import { ResistBucket, refoldRowKeys } from '../src/main/resist/ledger'
import { buildSpellDb, keepsSpellKey, loadSpellDb } from '../src/main/data/spellDb'
import { suggestionCoverageId } from '../src/renderer/src/features/alerts/suggestions'
import type { ResistRow } from '../src/shared/resistTypes'

interface FixtureRow {
  name: string
  key: string
}
const FIXTURE: FixtureRow[] = (
  JSON.parse(readFileSync(new URL('./fixtures/spell-key-parity.json', import.meta.url), 'utf8')) as {
    names: FixtureRow[]
  }
).names

/**
 * The shape the key was not idempotent on until 2026-12-06: a base that still ends in a rank word
 * once one tail is cut (`Spell IV IV`). The key cuts every rank word since, so this is never true
 * of a key; it stays as the guard K2 states.
 */
const twoRankWords = (name: string): boolean => RANK_TAIL_RE.test(spellCanonKey(name))

/** The engine's key BEFORE 2026-11-30: case-sensitive rank tail, apostrophes kept. */
function oldEngineKey(name: string): string {
  return name.trim().replace(/ (?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/, '').trim().toLowerCase()
}
/** The DB's (and `timerNameKey`'s) key before that day: case-insensitive tail, apostrophes kept. */
function oldDbKey(name: string): string {
  return name.trim().replace(/ (?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/i, '').trim().toLowerCase()
}

test('K1 every fixture name keys as the fixture says (the engine reads the same file)', () => {
  assert.ok(FIXTURE.length > 300, 'the fixture carries the catalog names, not just the hand-picked ones')
  for (const { name, key } of FIXTURE) assert.equal(spellCanonKey(name), key, JSON.stringify(name))
})

test('K1b the hand-picked shapes', () => {
  assert.equal(spellCanonKey("O`Keil's Radiation"), 'okeils radiation')
  assert.equal(spellCanonKey("O'Keils Radiation"), 'okeils radiation')
  assert.equal(spellCanonKey("Torbas' Acid Blast"), 'torbas acid blast')
  assert.equal(spellCanonKey('Denon’s Disruptive Discord IV'), 'denons disruptive discord')
  // The rank words, any case; only at the end, only I-XI (XI from Rulers of Kunark), only after a
  // space; every one of them (2026-12-06: an upgraded spell whose own name ends in a numeral,
  // `Burnout III X`).
  assert.equal(spellCanonKey('Mesmerization iii'), 'mesmerization')
  assert.equal(spellCanonKey('Rune XI'), 'rune')
  assert.equal(spellCanonKey('Rune XII'), 'rune xii')
  assert.equal(spellCanonKey('Spell IV IV'), 'spell')
  assert.equal(spellCanonKey('Burnout III X'), spellCanonKey('Burnout III'), 'the cast and its fade meet')
  assert.equal(spellCanonKey('Yaulp II I'), 'yaulp')
  assert.equal(spellCanonKey('Shadow Vortex'), 'shadow vortex')
  assert.equal(spellCanonKey(' X'), 'x')
  // Inner whitespace is NOT collapsed: the client spells two NPC names with a double space.
  assert.equal(spellCanonKey("Rallos Zek Acolyte's  Assaulting Ice"), 'rallos zek acolytes  assaulting ice')
})

test('K2 every alias is the key, over the fixture and the whole DB', () => {
  const dbNames = loadSpellDb().spells.map((s) => s.name)
  assert.deepEqual(dbNames.filter(twoRankWords), [], 'no catalog name has the shape the key cannot re-fold')
  const names = [...FIXTURE.map((r) => r.name).filter((n) => !twoRankWords(n)), ...dbNames]
  for (const name of names) {
    const key = spellCanonKey(name)
    assert.equal(spellLineKey(name), key, name)
    assert.equal(timerNameKey(name), key, name)
    // Idempotent, and blind to case: a key computed from a stored key or a lowercased name agrees.
    assert.equal(spellCanonKey(key), key, name)
    assert.equal(spellCanonKey(name.toLowerCase()), key, name)
    // The display strip keeps case and punctuation and cuts the same tail.
    assert.equal(timerNameBase(name), stripRankTail(name), name)
  }
})

test('K3 a key an older build stored re-folds to the new key', () => {
  for (const { name, key } of FIXTURE.filter((r) => !twoRankWords(r.name))) {
    assert.equal(spellCanonKey(oldEngineKey(name)), key, name)
    assert.equal(spellCanonKey(oldDbKey(name)), key, name)
  }
})

function row(over: Partial<ResistRow>): ResistRow {
  return {
    mobKey: 'a gnoll',
    spellKey: 'x',
    family: 'cast',
    casterKind: 'self',
    casterLevel: 30,
    mobLevel: 20,
    debuffs: '',
    rank: 0,
    overchannel: false,
    resist: 0,
    land: 0,
    dmg: {},
    firstTs: 100,
    lastTs: 100,
    ...over
  }
}

test('K3a a persisted resist row keyed the old way is found, and summed with its new-key twin', () => {
  const bucket = new ResistBucket()
  bucket.seed([
    row({ spellKey: "denon's disruptive discord", debuffs: "tashan's|o`keil's radiation", resist: 2, land: 1, dmg: { '9': 1 }, firstTs: 50, lastTs: 60 }),
    row({ spellKey: 'denons disruptive discord', debuffs: 'okeils radiation|tashans', resist: 1, land: 4, dmg: { '9': 2, '11': 1 }, firstTs: 70, lastTs: 90 })
  ])
  const rows = bucket.rows()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].spellKey, 'denons disruptive discord')
  assert.equal(rows[0].debuffs, 'okeils radiation|tashans')
  assert.deepEqual([rows[0].resist, rows[0].land, rows[0].dmg, rows[0].firstTs, rows[0].lastTs], [3, 5, { '9': 3, '11': 1 }, 50, 90])
  // A row this build wrote comes back as it was, the same object.
  const fresh = row({ spellKey: 'malosi', debuffs: 'tashania' })
  assert.equal(refoldRowKeys(fresh), fresh)
})

test('K3b a buff allow-list choice stored under the old key still answers for its spell', () => {
  const prefs = normalizeBuffAllowPrefs({
    optIn: true,
    lines: { "o`keil's radiation": true, "selo's accelerando": false, 'clarity ii': true }
  })
  assert.equal(buffAllowAllowed(prefs, timerNameKey("O`Keil's Radiation IV")), true)
  assert.equal(buffAllowAllowed(prefs, timerNameKey('Clarity')), true)
  assert.deepEqual(prefs.lines, { 'okeils radiation': true, 'selos accelerando': false, clarity: true })
  // Two stored spellings of one line: the check wins, whichever came first.
  const both = normalizeBuffAllowPrefs({ optIn: true, lines: { 'okeils radiation': false, "o'keils radiation": true } })
  assert.deepEqual(both.lines, { 'okeils radiation': true })
})

test('K3c an alert created from a suggestion under the old catalog key still checks its chip', () => {
  const stored = "suggest:o`keil's radiation:wearsOff"
  const today = 'suggest:okeils radiation:wearsOff'
  assert.equal(suggestionCoverageId(stored), suggestionCoverageId(today))
  // The rank templates still fold to one id per line and template.
  assert.equal(suggestionCoverageId("suggest:denon's disruptive discord:castRank:denons-disruptive-discord-iv"), 'suggest:denons disruptive discord:castRank')
  // Untouched shapes.
  assert.equal(suggestionCoverageId('suggest:illusion:fade'), 'suggest:illusion:fade')
  assert.equal(suggestionCoverageId('my-own-alert'), 'my-own-alert')
  assert.equal(suggestionCoverageId('suggest:clarity:wearsOff::rank:clarity-ii'), 'suggest:clarity:wearsOff::rank:clarity-ii')
})

test('K3d an engine snapshot keyed by the one key needs no re-keying (normalizeObservedRanks is the identity on it)', () => {
  const snap: ObservedSpellRanksSnap = {}
  for (const { name, key } of FIXTURE.filter((r) => r.key !== '' && !twoRankWords(r.name))) {
    snap[key] = { key, name: stripRankTail(name), rank: 3, merges: 0, firstAt: 1, lastAt: 2 }
  }
  assert.deepEqual(normalizeObservedRanks(snap), snap)
  assert.equal(observedRankRow(snap, "Denon's Disruptive Discord IV")?.rank, 3)
  // And it still rescues a snapshot from an engine built before the change.
  const old: ObservedSpellRanksSnap = {
    "denon's disruptive discord": { key: "denon's disruptive discord", name: "Denon's Disruptive Discord", rank: 4, merges: 1, firstAt: 1, lastAt: 2 }
  }
  assert.equal(observedRankRow(normalizeObservedRanks(old), "Denon's Disruptive Discord")?.rank, 4)
})

test('K4 the one numeral table', () => {
  assert.equal(RANK_NUMERALS.length, 11, 'I to XI: Rulers of Kunark adds rank 11')
  RANK_NUMERALS.forEach((n, i) => {
    assert.equal(romanRank(i + 1), n)
    assert.equal(rankOfNumeral(n), i + 1)
    assert.equal(rankOfNumeral(n.toLowerCase()), i + 1)
    assert.equal(spellRank(`Rune ${n}`), i + 1)
    assert.equal(parseSpellRank(`Rune ${n.toLowerCase()}`).rank, i + 1)
  })
  assert.equal(romanRank(11), 'XI')
  assert.equal(rankOfNumeral('XI'), 11)
  assert.equal(parseSpellRank('Mesmerization XI').rank, 11)
  assert.equal(spellRank('Clarity XI'), 11)
  assert.equal(romanRank(12), '12', 'no source states a rank above XI')
  assert.equal(rankOfNumeral('XII'), 0)
  assert.equal(spellRank('Clarity'), 0)
  assert.equal(rowRankLabel('Clarity', 'Clarity ii'), 'II')
})

test('K5 a key two spellings share is kept by the one the log speaks (more apostrophe marks)', () => {
  assert.equal(keepsSpellKey("O`Keil's Radiation", "O'Keils Radiation"), true)
  assert.equal(keepsSpellKey("O'Keils Radiation", "O`Keil's Radiation"), false)
  assert.equal(keepsSpellKey("Turgur`s Insects", "Turgur's Insects"), false, 'a tie keeps the first')
  assert.equal(keepsSpellKey('Rune II', undefined), true)
  const db = loadSpellDb()
  assert.equal(db.byKey.get(spellCanonKey("O`Keil's Radiation"))?.name, "O`Keil's Radiation")
  assert.equal(db.byKey.get(spellCanonKey("Turgur's Insects"))?.name, "Turgur's Insects")
  // The displaced row keeps its place in the map's order, as the engine's `by_key_order` does.
  const tiny = buildSpellDb([
    { name: "O'Keils Radiation" } as never,
    { name: 'Clarity' } as never,
    { name: "O`Keil's Radiation" } as never
  ])
  assert.deepEqual([...tiny.byKey.values()].map((s) => s.name), ["O`Keil's Radiation", 'Clarity'])
})

interface UpgradeRow extends SpellUpgrade {
  name: string
  merged?: boolean
}
const UPGRADES: UpgradeRow[] = (
  JSON.parse(readFileSync(new URL('./fixtures/spell-key-parity.json', import.meta.url), 'utf8')) as { upgrades: UpgradeRow[] }
).upgrades

test('K6 which spell and upgrade a cast or merge names (the engine reads the same rows)', () => {
  assert.ok(UPGRADES.length > 10)
  for (const { name, merged, spell, key, rank } of UPGRADES) {
    assert.deepEqual(merged === true ? spellUpgradeMerged(name) : spellUpgrade(name), { spell, key, rank }, JSON.stringify(name))
  }
})

test("K6b an observed rank is read by the spell's own name, never as the family's rank", () => {
  const row = (key: string, name: string, over: Partial<ObservedSpellRanksSnap[string]> = {}): ObservedSpellRanksSnap[string] => ({
    key, name, rank: 10, merges: 1, firstAt: 1, lastAt: 2, mergedRank: 10, castRank: 10, ...over
  })
  const snap = normalizeObservedRanks({ 'burnout iii': row('burnout iii', 'Burnout III') })
  assert.equal(observedRankRow(snap, 'Burnout III')?.rank, 10, 'the catalog row Burnout III')
  assert.equal(observedRankRow(snap, 'Burnout III X')?.rank, 10, 'the cast name')
  assert.equal(observedRankRow(snap, 'Burnout'), undefined, 'Burnout was never upgraded')
  // A row an older engine saved: Burnout III read as Burnout at III by a cast, no merge. Dropped.
  const old = normalizeObservedRanks({
    burnout: row('burnout', 'Burnout', { rank: 3, castRank: 3, mergedRank: undefined, merges: 0 }),
    yaulp: row('yaulp', 'Yaulp', { rank: 2, castRank: 2, mergedRank: 2 }),
    cannibalize: row('cannibalize', 'Cannibalize', { rank: 5, castRank: 5, mergedRank: 5 }),
    cannibalization: row('cannibalization', 'Cannibalization', { rank: 1, castRank: 1, mergedRank: undefined, merges: 0 })
  })
  assert.equal(observedRankRow(old, 'Burnout'), undefined)
  assert.deepEqual([observedRankRow(old, 'Yaulp')?.rank, observedRankRow(old, 'Yaulp')?.castRank], [2, undefined], 'the merge half stays')
  assert.equal(observedRankRow(old, 'Cannibalize')?.rank, 5, 'Cannibalize V names no spell of its own')
  assert.equal(observedRankRow(old, 'Cannibalization I'), undefined)
  assert.equal(observedRankRow(old, 'Cannibalization'), undefined, "the AA's spell is no upgrade")
})
