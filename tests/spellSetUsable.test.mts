// Best in slot's buff column counts only the suggested buffs the character can cast now (owner,
// 2026-12-14: "use the buffs recommended, as long as i can use them, some of those spells i can't even
// use yet until i put motes into them"). src/shared/spellSetUsable.ts; the words are bisText's.
//
// Real data: the owner's trio (SHM/WAR/MNK) at 55, where the full suggestion's AC is Shroud of the Spirits
// (L54, AC 22 in the game window's numbers, spellAcUnits.json) and Rage (permanent, AC 15, 19 at IX).

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import { outsideStats } from '../src/shared/planner/statOutside'
import { normalizeObservedRanks, type ObservedSpellRanksSnap } from '../src/shared/spellRanks'
import { rankedUnlocks } from '../src/shared/spellRankLevel'
import { knownSpells } from '../src/shared/spellSetKnown'
import { usableTrioBuffs, unusableSpells, type TrioBuffs, type UsableEvidence } from '../src/shared/spellSetUsable'
import { ITEM_AC_NOTE, buffWords, outsideText } from '../src/renderer/src/features/gear/bisText'

const REAL = buildLevelUnlocks()
const TRIO = ['SHM', 'WAR', 'MNK'] as const

const row = (name: string, rank: number): ObservedSpellRanksSnap[string] => ({ key: name.toLowerCase(), name, rank, merges: 0, firstAt: 1, lastAt: 1 })
/** The ranks the log saw, as the module serves them, and the dataset they lower. */
function seen(held: Record<string, number>): { raw: ObservedSpellRanksSnap; ranks: ObservedSpellRanksSnap } {
  const raw = Object.fromEntries(Object.entries(held).map(([name, rank]) => [name.toLowerCase(), row(name, rank)]))
  return { raw, ranks: normalizeObservedRanks(raw) }
}

/** Every SHM spell at or under 55 as the book, less `missing`. */
function bookWithout(...missing: string[]): string[] {
  return REAL.spells.filter((s) => s.at.some((p) => p.cls === 'SHM' && p.level <= 55) && !missing.includes(s.name)).map((s) => s.name)
}

function trio(held: Record<string, number>, ev: Partial<UsableEvidence>, level = 55): TrioBuffs {
  const { raw, ranks } = seen(held)
  const data = rankedUnlocks(REAL, raw)
  return usableTrioBuffs(data, { classes: TRIO, level }, { cap: 55, ranks }, { book: null, known: knownSpells({ ranks }), level: null, ...ev })
}

const acFrom = (t: TrioBuffs): [number, string[]][] => t.totals.flatMap((x) => x.points.filter((p) => p.key === 'AC').map((p): [number, string[]] => [p.amount, p.from]))

test('a buff the spellbook lacks is not counted, and the rung you hold takes its line (Guardian for an unscribed Shroud)', () => {
  const t = trio({ Rage: 9, Guardian: 4 }, { book: bookWithout('Shroud of the Spirits'), level: 55 })
  const shroud = t.skipped.find((b) => b.name === 'Shroud of the Spirits')
  assert.deepEqual(shroud?.reason, { why: 'not-scribed' })
  assert.equal(shroud?.because, 'not scribed')
  assert.deepEqual(shroud?.keys, ['AC'])
  assert.ok(!t.counted.some((b) => b.name === 'Shroud of the Spirits'))
  const guardian = t.counted.find((b) => b.name === 'Guardian')
  assert.equal(guardian?.label, 'Guardian IV', 'named at the rank held')
  assert.deepEqual(acFrom(t).map(([, from]) => from).flat().sort(), ['Guardian', 'Rage'])
  // The owner's Guardian IV window at 55: "Increases Armor Class by 20 (22)" (the wiki's 24 read 27 here before).
  assert.ok(acFrom(t).some(([amount, from]) => amount === 22 && from.includes('Guardian')), JSON.stringify(acFrom(t)))
})

test('a usable buff counts at its known rank: Rage IX is AC 19, not the base 15', () => {
  const t = trio({ Rage: 9 }, { book: bookWithout(), level: 55 })
  const rage = t.counted.find((b) => b.name === 'Rage')
  assert.equal(rage?.label, 'Rage IX')
  assert.ok(acFrom(t).some(([amount, from]) => amount === 19 && from.includes('Rage')), JSON.stringify(acFrom(t)))
  assert.equal(t.skipped.length, 0, 'everything scribed and usable at 55: nothing skipped')
})

test('a buff above your level at the rank you hold needs motes; the rank that brings it down counts it, boosted', () => {
  // Talisman of Kragg is L55: at 53 it needs rank IV (2 ranks a level).
  const low = trio({}, { book: bookWithout(), level: 53 })
  const kragg = low.skipped.find((b) => b.name === 'Talisman of Kragg')
  assert.equal(kragg?.reason.why, 'needs-motes', JSON.stringify(kragg?.reason))
  assert.match(kragg?.because ?? '', /^needs motes: rank IV to use at 53 \(\d+ mote points\)$/)
  assert.ok(!low.counted.some((b) => b.name === 'Talisman of Kragg'))
  const held = trio({ 'Talisman of Kragg': 4 }, { book: bookWithout(), level: 53 })
  const counted = held.counted.find((b) => b.name === 'Talisman of Kragg')
  assert.equal(counted?.label, 'Talisman of Kragg IV')
  const hp = held.totals.flatMap((x) => x.points).find((p) => p.key === 'HP' && p.from.includes('Talisman of Kragg'))
  assert.ok(hp !== undefined && hp.amount > 365, `boosted past the base 365: ${String(hp?.amount)}`)
})

test('a spell no upgrade within the cap brings down to your level needs a level, not motes', () => {
  const reasons = unusableSpells(REAL, { classes: TRIO, level: 55 }, { book: bookWithout(), known: null, level: 40 }, null)
  assert.deepEqual(reasons.get('Talisman of Kragg'), { why: 'needs-level', level: 55 })
})

test('unknown usability (no spellbook export, nothing in the log): not counted, named "not seen in your spellbook"', () => {
  const t = trio({ Rage: 9 }, { level: 55 })
  const shroud = t.skipped.find((b) => b.name === 'Shroud of the Spirits')
  assert.deepEqual(shroud?.reason, { why: 'not-seen' })
  assert.match(shroud?.because ?? '', /^not usable yet: not seen in your spellbook/)
  assert.ok(t.counted.some((b) => b.label === 'Rage IX'), 'the log saw Rage cast: it counts')
  assert.ok(!t.counted.some((b) => b.name === 'Shroud of the Spirits'))
})

test('no stated level: the Level box is yours, so a scribed spell under it counts', () => {
  const t = trio({}, { book: bookWithout(), level: null })
  assert.ok(t.counted.some((b) => b.name === 'Talisman of Kragg'))
})

test('the column hover: counted buffs at their rank, the skipped ones with why, and AC is item AC', () => {
  const t = trio({ Rage: 9, Guardian: 4 }, { book: bookWithout('Shroud of the Spirits', 'Riotous Health'), level: 55 })
  const o = outsideStats({ race: 'Iksar', classes: [...TRIO], eminence: 7 }, t.totals, t)
  const ac = buffWords(undefined, 'AC', o)
  assert.match(ac, /^Buffs: (Guardian IV, Rage IX|Rage IX, Guardian IV)\. Not counted: Shroud of the Spirits \(AC \+22\), not scribed\. /)
  assert.ok(ac.endsWith(ITEM_AC_NOTE))
  const sta = outsideText('STA', o)
  assert.match(sta, /Not counted: Riotous Health \(STA \+\d+\), not scribed\.$/)
  assert.ok(!outsideText('STR', o).includes('Not counted'), 'a row names only the skipped buffs of its own stat')
})
