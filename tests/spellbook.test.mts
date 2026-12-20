// THE SPELLBOOK'S ROWS (docs/plans/spell-upgrades-and-loadout.md §4.1) — the filters, the tier
// reading, the sort's null rule, and a run over the REAL committed corpus.
//
// Hand-authored rows for the rules, the real catalog for the shape. The split is the same one
// `spellStats.test.mts` makes and for the same reason: a scrape change must be able to break the
// corpus assertions without also breaking the grammar ones, or nobody can tell which moved.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { UnlockSpell } from '../src/shared/levelUnlocks'
import {
  PAYOFF_MARKS,
  magnitudeRatePercent,
  spellbookLadder,
  spellbookRow,
  spellbookRows
} from '../src/shared/spellbook'
import { spellMaxRankNow } from '../src/shared/eraScope'
import { spellMetricsAt } from '../src/shared/spellMetrics'
import { spellMetricsForLevel } from '../src/shared/bestSpells'
import { UPGRADE_CATEGORY_LABEL, UPGRADE_RATES } from '../src/shared/spellUpgrade'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import { assertCorpusFloor } from './corpusFloor.mts'

/** A catalog row with only what a case is about. */
function spell(over: Partial<UnlockSpell> & { name: string }): UnlockSpell {
  return { at: [{ cls: 'ENC', level: 20 }], ...over } as UnlockSpell
}

// =================================================================================================
// THE TIER READING
// =================================================================================================

test('every figure on a row is read at the row`s own stated tier', () => {
  const nuke = spell({
    name: 'Test Nuke',
    upgradeCategory: 'nuke',
    mana: 200,
    castTimeMs: 3000,
    hpLines: ['Decrease Hitpoints by 333'],
    metrics: { damage: 333 } as UnlockSpell['metrics']
  })
  const base = spellbookRow(nuke, 0)
  assert.equal(base.tier, 0)
  assert.equal(base.mana, 200)
  assert.equal(base.damage, 333)
  const five = spellbookRow(nuke, 5)
  assert.equal(five.tier, 5)
  assert.equal(five.mana, 180) // 200 x (1 - 0.02 x 5)
  assert.equal(five.damage, 432) // 333 + floor(333 x 6 x 5 / 100)
  // …and 432 is the Leveling tab's number for the same spell at the same rank, from its own reader.
  assert.equal(five.damage, spellMetricsAt({ effects: nuke.hpLines, rank: 5 }, 20)?.damage)
  // The row states the tier it was read at, so no caller can hold a figure without its tier.
  assert.equal(spellbookRow(nuke, 99).tier, spellMaxRankNow())
})

test('a DoT scales PER TICK - the Leveling tab`s number, never the total scaled on its own', () => {
  // The row used to hand the ladder its TOTAL (tick x ticks) and scale that. The game scales the
  // tick, and floor-then-multiply is not multiply-then-floor: Affliction is 6 a tick over 14 ticks,
  // and floor(6 x 1.15) is still 6, so at V it reads 84 - where the scaled total read 96. 386 of
  // the corpus's 1,170 (row, tier) pairs disagreed with the Leveling tab that way (2026-09-25).
  const affliction = spell({
    name: 'Test Affliction',
    upgradeCategory: 'dot',
    durationMs: 84000,
    hpLines: ['Decrease Hitpoints by 6 per tick'],
    metrics: { damage: 84 } as UnlockSpell['metrics']
  })
  assert.equal(spellbookRow(affliction, 0).damage, 84)
  assert.equal(spellbookRow(affliction, 5).damage, 84)
  // Odium's own ladder: a 387 tick reads 445 at V and 468 at VII (the log's numbers), times ticks.
  const odium = spell({
    name: 'Test Odium',
    upgradeCategory: 'dot',
    durationMs: 24000,
    hpLines: ['Decrease Hitpoints by 387 per tick'],
    metrics: { damage: 387 * 4 } as UnlockSpell['metrics']
  })
  assert.equal(spellbookRow(odium, 5).damage, 445 * 4)
  assert.equal(spellbookRow(odium, 7).damage, 468 * 4)
  // The law, stated once for both: the row IS the Leveling tab's reading at that rank, and so is
  // every rung of the ladder the Upgrades tab ranks from.
  for (const s of [affliction, odium]) {
    const ladder = spellbookLadder(s)
    for (const t of [0, 2, 5, 7, 10]) {
      const leveling = spellMetricsAt({ effects: s.hpLines, durationMs: s.durationMs, rank: t }, 20)
      assert.equal(spellbookRow(s, t).damage, leveling?.damage, `${s.name} at ${String(t)}`)
      assert.equal(ladder[t].damage, leveling?.damage, `${s.name} ladder at ${String(t)}`)
    }
  }
})

test('a category with no magnitude rate keeps its base figure at every tier, lines or not', () => {
  // Arch Lich: a beneficial self-DoT filed as a buff. The per-line reader WOULD scale its tick at
  // three percent; the category says a buff's numbers do not move, and no rate is invented for it.
  const lich = spell({
    name: 'Test Lich',
    upgradeCategory: 'buff',
    durationMs: 60000,
    hpLines: ['Decrease hitpoints by 20 per tick'],
    metrics: { damage: 200 } as UnlockSpell['metrics']
  })
  for (const t of [0, 5, 10]) assert.equal(spellbookRow(lich, t).damage, 200)
})

test('the Bear Form row says a buff`s numbers do not move', () => {
  const bear = spell({
    name: 'Form of the Bear',
    upgradeCategory: 'buff',
    mana: 100,
    castTimeMs: 4000,
    durationMs: 8640000
  })
  const row = spellbookRow(bear, 10)
  assert.equal(row.payoff.magnitude, false)
  assert.deepEqual([row.payoff.duration, row.payoff.mana, row.payoff.cast], [true, true, true])
  // …and the two figures it DOES buy really move.
  assert.equal(row.mana, 60)
  assert.equal(row.castSeconds, 2.4)
})

test('rung I of the slider is tier 1, not base - the evidence fold is for observed ranks only', () => {
  // `normalizeSpellRank` reads an observed 1 as 0 because the log cannot tell `Clarity I` from
  // `Clarity`. The slider's rung I ran through the same fold and printed the base figures (dot 387
  // / mana 100) under a label saying I, where the ladder's own tier 1 reads 398 / 98.
  const dot = spell({
    name: 'Test DoT',
    upgradeCategory: 'dot',
    mana: 100,
    durationMs: 6000,
    hpLines: ['Decrease Hitpoints by 387 per tick'],
    metrics: { damage: 387 } as UnlockSpell['metrics']
  })
  const base = spellbookRow(dot, 0)
  const one = spellbookRow(dot, 1)
  assert.equal(one.tier, 1)
  assert.notDeepEqual([one.mana, one.damage], [base.mana, base.damage])
  assert.deepEqual([one.mana, one.damage], [98, 398])
  const ladder = spellbookLadder(dot)
  assert.deepEqual([one.mana, one.damage], [ladder[1].mana, ladder[1].damage])
})

test('a spell stating no mana never grows one at any tier', () => {
  const song = spell({ name: 'Test Song', upgradeCategory: 'buff', durationMs: 60000 })
  for (const t of [0, 5, 10]) assert.equal(spellbookRow(song, t).mana, undefined)
})

// =================================================================================================
// THE FILTERS
// =================================================================================================

const CORPUS: UnlockSpell[] = [
  spell({ name: 'Alpha Nuke', upgradeCategory: 'nuke', at: [{ cls: 'WIZ', level: 10 }], mana: 50, metrics: { damage: 100 } as UnlockSpell['metrics'] }),
  spell({ name: 'Beta Buff', upgradeCategory: 'buff', at: [{ cls: 'CLR', level: 30 }], mana: 80, durationMs: 60000 }),
  spell({ name: 'Gamma Heal', upgradeCategory: 'heal', at: [{ cls: 'CLR', level: 20 }], mana: 120, metrics: { heal: 200 } as UnlockSpell['metrics'] }),
  spell({ name: 'Delta Debuff', upgradeCategory: 'debuff', at: [{ cls: 'ENC', level: 40 }], outOfEra: true })
]

test('an empty filter list filters NOTHING - that is the show-all state', () => {
  assert.equal(spellbookRows(CORPUS, {}, 0).length, 4)
  assert.equal(spellbookRows(CORPUS, { classes: [], categories: [] }, 0).length, 4)
})

test('the filters are AND-ed, each on its own axis', () => {
  assert.deepEqual(spellbookRows(CORPUS, { classes: ['CLR'] }, 0).map((r) => r.name), [
    'Gamma Heal',
    'Beta Buff'
  ])
  assert.deepEqual(spellbookRows(CORPUS, { categories: ['nuke', 'heal'] }, 0).map((r) => r.name), [
    'Alpha Nuke',
    'Gamma Heal'
  ])
  assert.deepEqual(spellbookRows(CORPUS, { maxLevel: 20 }, 0).map((r) => r.name), [
    'Alpha Nuke',
    'Gamma Heal'
  ])
  assert.deepEqual(spellbookRows(CORPUS, { text: 'beta' }, 0).map((r) => r.name), ['Beta Buff'])
  // Two axes at once.
  assert.deepEqual(
    spellbookRows(CORPUS, { classes: ['CLR'], categories: ['heal'] }, 0).map((r) => r.name),
    ['Gamma Heal']
  )
})

test('silence is not an era verdict', () => {
  // `outOfEra` is `true` or ABSENT. The three rows that never got a verdict are shown plainly.
  assert.equal(spellbookRows(CORPUS, { inEraOnly: true }, 0).length, 3)
  assert.equal(spellbookRows(CORPUS, {}, 0).length, 4)
})

test('the payoff filter is the owner`s question 2, both ways round', () => {
  // What is worth motes: the numbers move.
  assert.deepEqual(
    spellbookRows(CORPUS, { payoffMagnitudeOnly: true }, 0).map((r) => r.name),
    ['Alpha Nuke', 'Gamma Heal']
  )
  // …and its complement is the dead-ends list.
  assert.deepEqual(
    spellbookRows(CORPUS, { payoffMagnitudeOnly: false }, 0).map((r) => r.name),
    ['Gamma Heal', 'Beta Buff', 'Delta Debuff'].filter((n) => n !== 'Gamma Heal')
  )
})

// =================================================================================================
// THE SORT
// =================================================================================================

test('an absent figure sorts LAST in BOTH directions, never as the worst answer', () => {
  const byHeal = spellbookRows(CORPUS, { sort: 'heal' }, 0)
  const descHeal = spellbookRows(CORPUS, { sort: 'heal', desc: true }, 0)
  // Only one row states a heal at all; the other three have none and must trail either way.
  assert.equal(byHeal[0].name, 'Gamma Heal')
  assert.equal(descHeal[0].name, 'Gamma Heal')
  for (const list of [byHeal, descHeal]) {
    assert.deepEqual(list.slice(1).map((r) => r.heal), [undefined, undefined, undefined])
  }
})

test('ties break on the name, so the order is stable rather than incidental', () => {
  const rows = spellbookRows(
    [spell({ name: 'Zeta', upgradeCategory: 'buff' }), spell({ name: 'Aleph', upgradeCategory: 'buff' })],
    { sort: 'level' },
    0
  )
  assert.deepEqual(rows.map((r) => r.name), ['Aleph', 'Zeta'])
})

test('name sorts case-insensitively and level ascends by default', () => {
  assert.deepEqual(spellbookRows(CORPUS, { sort: 'name' }, 0).map((r) => r.name), [
    'Alpha Nuke',
    'Beta Buff',
    'Delta Debuff',
    'Gamma Heal'
  ])
  assert.deepEqual(spellbookRows(CORPUS, { sort: 'level' }, 0).map((r) => r.level), [10, 20, 30, 40])
})

test('every column sorts: Kind by its label, Line by its text (none last), Upgrade by how many gains it marks', () => {
  const kinds = spellbookRows(CORPUS, { sort: 'kind' }, 0).map((r) => r.category)
  assert.deepEqual(kinds, [...kinds].sort((a, b) => UPGRADE_CATEGORY_LABEL[a].localeCompare(UPGRADE_CATEGORY_LABEL[b])))
  const lined = spellbookRows(
    [spell({ name: 'No Line', upgradeCategory: 'buff' }), spell({ name: 'Zed', upgradeCategory: 'buff', line: 'Zeta line' }), spell({ name: 'Ay', upgradeCategory: 'buff', line: 'alpha line' })],
    { sort: 'line' },
    0
  )
  assert.deepEqual(lined.map((r) => r.name), ['Ay', 'Zed', 'No Line'])
  const marks = (r: { payoff: Record<string, unknown> }): number => PAYOFF_MARKS.filter((m) => r.payoff[m.key] === true).length
  const up = spellbookRows(CORPUS, { sort: 'upgrade', desc: true }, 0).map(marks)
  assert.deepEqual(up, [...up].sort((a, b) => b - a))
})

// =================================================================================================
// DISPLAY
// =================================================================================================

test('the payoff glyphs are five, distinct, and named in user-facing words', () => {
  assert.equal(PAYOFF_MARKS.length, 5)
  assert.equal(new Set(PAYOFF_MARKS.map((m) => m.glyph)).size, 5)
  for (const m of PAYOFF_MARKS) {
    // No em dashes (AGENTS.md, UI conventions).
    assert.ok(!/[–—]/.test(m.title), m.title)
  }
})

test('the magnitude rate says which categories scale and which do not', () => {
  assert.equal(magnitudeRatePercent('nuke'), 6)
  assert.equal(magnitudeRatePercent('dot'), 3)
  assert.equal(magnitudeRatePercent('heal'), 3)
  // The categories whose numbers never move answer null, not zero.
  assert.equal(magnitudeRatePercent('buff'), null)
  assert.equal(magnitudeRatePercent('debuff'), null)
  assert.equal(magnitudeRatePercent('cc'), null)
})

test('the ladder is the full eleven rungs and its base is the row', () => {
  const ladder = spellbookLadder(spell({ name: 'X', upgradeCategory: 'nuke', mana: 100 }))
  assert.equal(ladder.length, spellMaxRankNow() + 1)
  assert.equal(ladder[0].mana, 100)
})

// =================================================================================================
// THE REAL CORPUS
// =================================================================================================

const REAL = buildLevelUnlocks(null).spells

test('the real catalog folds into rows, and every row is filed in a category', () => {
  assertCorpusFloor(REAL.length, 1452, 'unlock corpus rows')
  for (const s of REAL) {
    assert.ok(s.upgradeCategory !== undefined, `${s.name} has no upgrade category`)
  }
})

test('Form of the Bear: the WIS grant does not move, which is the half nothing disputes', () => {
  const bear = REAL.find((s) => s.name === 'Form of the Bear')
  assert.ok(bear !== undefined, 'Form of the Bear is in the unlock corpus')
  const row = spellbookRow(bear, 8)
  // The grant is READ AND STATED, which is the owner's "it just says the name" complaint answered…
  assert.deepEqual(row.grants.map((g) => `${g.key} ${String(g.amount)}`), ['WIS 5'])
  // …and it is the SAME 5 at tier 8 as at base. No category scales a stat grant, so this holds for
  // every buff in the game regardless of how the category question below is settled.
  assert.deepEqual(spellbookRow(bear, 0).grants, row.grants)
})

test('Form of the Bear is a buff, not a HoT: its 1-a-tick regen is a rider (the owner agreed in 2026-09)', () => {
  // The owner (2026-09-10): Bear Form's regen does not scale. This test used to pin the conflict:
  // the catalog's `Increase Hit points by 1 per tick` read as a HoT, same as Regeneration. Resolved
  // 2026-11-30 by `spellMetrics.countsAsFigure`: a flat 1-a-tick increase on a spell lasting a minute
  // or more is a rider (under a minute it is a heal over time), the floor the
  // client reader already drew (`MIN_CLIENT_HP_MAGNITUDE`). Measured on spells.json, it re-files
  // exactly three spells (Form of the Bear, Illusion: Troll, Phantom Leather), all buffs.
  const bear = REAL.find((s) => s.name === 'Form of the Bear')
  assert.ok(bear !== undefined)
  assert.equal(spellbookRow(bear, 8).category, 'buff')
  assert.equal(bear.metrics, undefined, 'no healing figures')
  const regen = REAL.find((s) => s.name === 'Regeneration')
  assert.ok(regen !== undefined)
  assert.equal(spellbookRow(regen, 8).category, 'hot', 'a real regen spell is still a HoT')
})

/** One real row against the Leveling tab's reader at one rank: the sides compared, or 0. */
function sidesAgreeing(s: UnlockSpell, t: number): number {
  const row = spellbookRow(s, t)
  if (!row.payoff.magnitude) return 0
  const rate = UPGRADE_RATES[row.category]
  const leveling = spellMetricsForLevel(s, Math.min(...s.at.map((p) => p.level)), { rank: t })
  let compared = 0
  for (const side of ['damage', 'heal'] as const) {
    if (rate[side] === null || (s.metrics?.[side] ?? 0) <= 0) continue
    assert.equal(row[side], leveling?.[side], `${s.name} ${side} at ${String(t)}`)
    compared++
  }
  return compared
}

test('the real corpus prints the Leveling tab`s number at every tier wherever its category scales', () => {
  // The cross-check the validator ran (2026-09-25): every row with a figure, at three ranks, against
  // the Leveling tab's reader with the same inputs. Rows whose category has no rate for that side
  // are the deliberate exceptions (Arch Lich, Cannibalize) and the measured statics (Chloroplast).
  let compared = 0
  for (const s of REAL) for (const t of [2, 5, 10]) compared += sidesAgreeing(s, t)
  assert.ok(compared > 1000, `${String(compared)} (row, tier) pairs compared`)
})

test('the whole corpus reads at tier 10 without producing a NaN', () => {
  for (const s of REAL) {
    const row = spellbookRow(s, spellMaxRankNow())
    for (const v of [row.mana, row.castSeconds, row.damage, row.heal]) {
      assert.ok(v === undefined || Number.isFinite(v), `${s.name}: ${String(v)}`)
    }
  }
})

test('a real query narrows the real corpus', () => {
  const hastes = spellbookRows(REAL, { text: 'celerity' }, 0)
  assert.ok(hastes.length >= 1, 'Celerity is findable by name')
  const clr = spellbookRows(REAL, { classes: ['CLR'] }, 0)
  assert.ok(clr.length > 50 && clr.length < REAL.length, `CLR: ${String(clr.length)} rows`)
  for (const r of clr) assert.ok(r.at.some((p) => p.cls === 'CLR'), r.name)
})

// =================================================================================================
// NEWEST RANK ONLY (owner ask 2026-09-10)
// =================================================================================================
//
// *"can we get a 'latest level' or 'highest version' toggle chip on the spellbook tab also? I don't
// need to see 5 different versions of regeneration or poison resist etc"*.

test('the chip hides lower rungs and keeps the top of each line', () => {
  const trio: ClassAbbr[] = ['MNK', 'SHM', 'WAR']
  const all = spellbookRows(REAL, { classes: trio }, 0)
  const top = spellbookRows(REAL, { classes: trio, newestOnly: true }, 0)
  assert.ok(top.length < all.length, 'it has to actually hide something')
  const kept = new Set(top.map((r) => r.name))
  // The regen ladder for this trio is Regeneration -> Chloroplast -> Regrowth, and REGROWTH IS OUT
  // OF ERA - so the top OBTAINABLE rung is Chloroplast, and that is the one that stands.
  //
  // This test asserted the opposite until 2026-09-10, when Malkil read the chip and said so:
  // *"The spells not available yet is definitely messing with Newest Version."* He was right. The
  // fold hid a rung whenever a later one existed, without asking whether the later one is in the
  // game - so a shaman lost the regen he can cast in favour of one that does not exist yet, which
  // is the worst possible answer for a chip whose promise is "show me the one to use".
  assert.ok(kept.has('Chloroplast'), 'the top OBTAINABLE rung stays')
  assert.ok(!kept.has('Regeneration'), 'the rung below it still goes')
  assert.ok(kept.has('Regrowth'), 'and the out-of-era rung is still DRAWN - it just hides nothing')
  // …and it is the SHIPPED ladder doing it, not a name match: none of those three share a word.
})

test('NO SPELL LINE DISAPPEARS - the invariant that makes the chip honest', () => {
  // THE FIRST CUT OF THIS FAILED HERE, and it is the failure worth a test rather than a comment: it
  // hid anything the corpus said was superseded by anything at all, including by rungs this trio
  // cannot cast. Whole ladders vanished - a reader asking for "the newest Regeneration" was shown
  // no Regeneration at all, which is worse than the five rows he was complaining about.
  const trio: ClassAbbr[] = ['MNK', 'SHM', 'WAR']
  const visible = new Set(spellbookRows(REAL, { classes: trio }, 0).map((r) => r.name))
  const kept = new Set(spellbookRows(REAL, { classes: trio, newestOnly: true }, 0).map((r) => r.name))

  // Union-find over `replaces`, restricted to what this trio can see - one component per line.
  const parent = new Map<string, string>()
  for (const n of visible) parent.set(n, n)
  const find = (x: string): string => {
    let r = x
    for (;;) {
      const up = parent.get(r)
      if (up === undefined || up === r) return r
      r = up
    }
  }
  const join = (x: string, y: string): void => {
    const a = find(x)
    const b = find(y)
    if (a !== b) parent.set(a, b)
  }
  // A ladder's shared `line` name joins its rungs too: the chip's same-line rule reads it (Malosi's
  // `replaces` names "Malisement", so only the line ties it to Malaise).
  const ladderHead = new Map<string, string>()
  for (const s of REAL) {
    if (!visible.has(s.name)) continue
    for (const r of s.replaces ?? []) if (visible.has(r.name)) join(s.name, r.name)
    if (s.line === undefined || s.lineSet === true) continue
    const head = ladderHead.get(s.line)
    if (head === undefined) ladderHead.set(s.line, s.name)
    else join(s.name, head)
  }
  const lines = new Map<string, string[]>()
  for (const n of visible) {
    const root = find(n)
    const members = lines.get(root)
    if (members) members.push(n)
    else lines.set(root, [n])
  }
  const dead = [...lines.values()].filter((members) => !members.some((m) => kept.has(m)))
  assert.deepEqual(dead, [], 'every line must still show at least its highest visible rung')
})

test('an empty class filter still folds the ladders, and a narrow one folds only its own', () => {
  // The scoping rule: a rung is hidden only when its replacement belongs to a class ON SCREEN.
  // Filtered to WIZ, a Shaman's ladders are none of this filter's business.
  const wiz = spellbookRows(REAL, { classes: ['WIZ'], newestOnly: true }, 0)
  assert.ok(wiz.every((r) => r.at.some((p) => p.cls === 'WIZ')), 'the class filter still holds')
  const everyone = spellbookRows(REAL, { newestOnly: true }, 0)
  assert.ok(everyone.length < REAL.length, 'an empty filter shows every class, so every rung counts')
})

test('the chip reads the one newest-rung rule: castable by a class on screen at the level box, and the same line', () => {
  // 2026-11-30: the chip took every `replaces` edge of a row that survived the level box, and a row
  // survives on the lowest level ANY class gains it at. A level-30 cleric lost Endure Cold behind
  // Resist Cold (cleric 38); a level-50 shaman lost Alacrity behind Celerity (shaman 56); and a
  // level-40 enchanter kept Illusion: Erudite, which `replaces` cannot order against Illusion:
  // Halfling (both 12). A SET is not a ladder: Enchant Clay and the wizard's Gates stay.
  const names = (classes: ClassAbbr[], maxLevel: number): Set<string> =>
    new Set(spellbookRows(REAL, { classes, maxLevel, newestOnly: true }, 0).map((r) => r.name))
  assert.ok(names(['CLR'], 30).has('Endure Cold'), 'the cleric casts Resist Cold only at 38')
  assert.ok(!names(['CLR'], 40).has('Endure Cold'), 'and from 38 it goes')
  assert.ok(names(['SHM'], 50).has('Alacrity'), 'the shaman casts Celerity only at 56')
  assert.ok(!names(['ENC'], 40).has('Illusion: Erudite'), 'a higher rung of the same line supersedes')
  assert.ok(names(['ENC'], 40).has('Enchant Clay'), 'Enchant Gold does not make Enchanted Clay')
  assert.ok(names(['WIZ'], 50).has('Toxxulia Gate') && names(['WIZ'], 50).has('North Karana Gate'), 'each Gate is a destination')
})

// =================================================================================================
// THE FIELDS THAT RIDE ALONG (regression, 2026-09-10)
// =================================================================================================

test('a row carries the icon, the line and what it replaces - all three, off one source row', () => {
  // THE ICON WENT MISSING TWICE IN ONE EVENING, both times in a refactor rather than a decision:
  // the assignments for these three fields sat as three hand-written `!== undefined` guards, and a
  // change that replaced two of them dropped the third. The owner saw it within the hour -
  // *"spells lost icons?"* - and this test is why it cannot happen a third time quietly.
  //
  // They are one fragment now (`lineFields`), which is the same argument `positive` makes about the
  // tier base: a guard per field is a chance to lose one.
  const row = spellbookRow(
    spell({
      name: 'Test Ladder',
      upgradeCategory: 'buff',
      iconId: 165,
      line: 'Test line',
      replaces: [
        { name: 'Older Thing', cls: 'ENC' },
        // The catalog states one entry PER CLASS, so a multi-class line repeats its predecessor.
        { name: 'Older Thing', cls: 'CLR' }
      ]
    }),
    0
  )
  assert.equal(row.iconId, 165, 'the gem icon survives the fold')
  assert.equal(row.line, 'Test line', 'and so does the spell line - the game`s stacking group')
  assert.deepEqual(row.replaces, ['Older Thing'], 'deduped across the classes that state it')
})

test('a source row stating none of the three leaves all three ABSENT, never zero or empty', () => {
  // Law 1 at the field level: an absent icon is not icon 0, and no line is not an empty string.
  const row = spellbookRow(spell({ name: 'Bare', upgradeCategory: 'buff' }), 0)
  assert.equal(row.iconId, undefined)
  assert.equal(row.line, undefined)
  assert.equal(row.replaces, undefined)
})

test('the Classes column narrows to the filter, and the row keeps the whole list', () => {
  // Malkil's declutter ask. `shownAt` is what the cell draws and `at` is what its hover draws, so
  // the narrowing must never destroy the full list - and with NO filter the two are the same.
  const many = spell({
    name: 'Widely Known',
    upgradeCategory: 'buff',
    at: [
      { cls: 'SHM', level: 1 },
      { cls: 'DRU', level: 4 },
      { cls: 'CLR', level: 9 }
    ]
  })
  const [narrowed] = spellbookRows([many], { classes: ['SHM'] }, 0)
  assert.deepEqual(narrowed.shownAt, [{ cls: 'SHM', level: 1 }], 'the cell shows only what you asked')
  assert.equal(narrowed.at.length, 3, 'and the row still knows every class that gains it')
  const [unfiltered] = spellbookRows([many], {}, 0)
  assert.deepEqual(unfiltered.shownAt, unfiltered.at, 'no filter means no narrowing')
})

test('the Lasts column is absent for an instant and GROWS with the tier', () => {
  // Malkil's ask (2026-09-10): *"it would be nice to see a Duration column as well for any spell
  // that has a duration other than Permanent or Instant"*. Absent is exactly those two cases - an
  // instant has no ticks and a permanent has no end - so the column claims nothing rather than
  // printing a zero (law 1).
  const instant = spellbookRow(spell({ name: 'Zap', upgradeCategory: 'nuke', damage: 100 }), 0)
  assert.equal(instant.durationTicks, undefined, 'a nuke states no duration')

  // …and it is READ AT THE TIER, which matters because duration is one of the few things a mote
  // rank genuinely moves. It is the column where the slider does visible work on a buff, while the
  // stats beside it never budge.
  const buff = spell({ name: 'Long Buff', upgradeCategory: 'buff', durationMs: 660_000 })
  const base = spellbookRow(buff, 0).durationTicks
  const top = spellbookRow(buff, spellMaxRankNow()).durationTicks
  assert.equal(base, 110, '11 minutes is 110 ticks')
  assert.ok(top !== undefined && top > base, `tier ${String(spellMaxRankNow())} lasts longer: ${String(top)}`)
})

test('the real corpus states a duration on the spells that have one, and not on the rest', () => {
  const rows = spellbookRows(REAL, {}, 0)
  const stated = rows.filter((r) => r.durationTicks !== undefined)
  assert.ok(stated.length > 500, `only ${String(stated.length)} rows state a duration`)
  assert.ok(stated.length < rows.length, 'and the instants and permanents state none')
  // Nothing states a zero or a negative - the placeholder is what says "no duration here".
  for (const r of stated) assert.ok(r.durationTicks !== undefined && r.durationTicks > 0, r.name)
})
