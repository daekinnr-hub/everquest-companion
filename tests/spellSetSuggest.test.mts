// THE SUGGESTED SPELL SET (src/shared/spellSetSuggest.ts; fork #13, owner 2026-11-29: "he wants to
// be able to say 'givve me the best Reincarnate buff set' or something and it give me the best for
// his level", "and also he wants it to recommend so he can manually pick it").
//
// THE CLAIM UNDER TEST: for the classes and level asked, each kind is the Loadout tab's own ranking
// (buffs: the stacking solver; heals and damage: the Leveling tab's tables spent breadth first),
// limited to what the Lines tab lists (classes merge: an outgrown rung is never suggested), trimmed
// to the gem count; and a saved set's older rungs are named with the rung that replaces them.
// With the ranks the log has seen, every spell is read at its rank; the newer rung always keeps its
// line's gem (owner, 2026-11-30), and an upgraded older rung then worth strictly more than it is an
// upgrade hint on that gem (and on the compare's line). The Undead box lets undead-only spells
// compete for damage gems; off, they are left out.

import assert from 'node:assert/strict'
import { isKnown } from '../src/shared/spellSetKnown'
import { test } from 'node:test'
import type { UnlockSpell } from '../src/shared/levelUnlocks'
import type { SpellSetFiles } from '../src/shared/spellSetsFile'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import { spellLineReference } from '../src/shared/spellLineRef'
import {
  compareSavedSet,
  pairSavedWithSuggested,
  pairingSummary,
  knownSpells,
  savedSetChoices,
  suggestSpellSet,
  suggestedSetText,
  upgradeHintText,
  SUGGEST_KINDS
} from '../src/shared/spellSetSuggest'

const REAL = buildLevelUnlocks()
const listedAt = (classes: string[], level: number): Set<string> =>
  new Set(spellLineReference(REAL.spells, classes as never, level).groups.flatMap((g) => g.picks.map((p) => p.name)))

test('the three kinds, in chip order', () => {
  assert.deepEqual(SUGGEST_KINDS.map((k) => k.label), ['Buffs', 'Heals', 'Combat'])
})

test('no classes, no suggestion', () => {
  const s = suggestSpellSet(REAL, [], 50, { kind: 'buff' })
  assert.deepEqual(s.gems, [])
  assert.equal(s.gemCount, 14)
})

for (const kind of ['buff', 'heal', 'damage'] as const) {
  test(`${kind}: a reincarnated cleric / shaman at 50 gets at most 14 gems, all on the Lines tab, all castable`, () => {
    const classes = ['CLR', 'SHM'] as never
    const s = suggestSpellSet(REAL, classes, 50, { kind })
    assert.ok(s.gems.length > 0, 'something to suggest')
    assert.ok(s.gems.length <= 14)
    const listed = listedAt(['CLR', 'SHM'], 50)
    for (const g of s.gems) {
      assert.ok(listed.has(g.name), `${g.name} is on the Lines tab (not an outgrown rung)`)
      assert.ok(g.level <= 50, `${g.name} is castable at 50`)
      assert.ok(g.why.length > 0)
    }
    assert.equal(new Set(s.gems.map((g) => g.name)).size, s.gems.length, 'each spell once')
  })
}

test('classes merge: Greater Healing (shaman) is never suggested once the cleric has Superior Healing', () => {
  const s = suggestSpellSet(REAL, ['CLR', 'SHM'] as never, 50, { kind: 'heal' })
  assert.ok(!s.gems.some((g) => g.name === 'Greater Healing'))
})

test('the gem count trims, and `more` says how many did not fit', () => {
  const full = suggestSpellSet(REAL, ['CLR', 'SHM'] as never, 50, { kind: 'heal', gems: 99 })
  const three = suggestSpellSet(REAL, ['CLR', 'SHM'] as never, 50, { kind: 'heal', gems: 3 })
  assert.deepEqual(three.gems.map((g) => g.name), full.gems.slice(0, 3).map((g) => g.name))
  assert.equal(three.more, full.gems.length - 3)
  // Combat's order depends on the gem count (its DoT kinds take only the room the roles leave,
  // spellCombatRoles.ts), so only the count is a prefix there.
  const fullCombat = suggestSpellSet(REAL, ['CLR', 'SHM'] as never, 50, { kind: 'damage', gems: 99 })
  const threeCombat = suggestSpellSet(REAL, ['CLR', 'SHM'] as never, 50, { kind: 'damage', gems: 3 })
  assert.equal(threeCombat.gems.length, 3)
  assert.equal(threeCombat.more, fullCombat.gems.length - 3)
})

test('damage spends breadth first: the best DD, DoT and AE before any second pick', () => {
  const s = suggestSpellSet(REAL, ['WIZ'] as never, 35, { kind: 'damage' })
  // A wizard at 35 has no DoT, so the first round is a DD and an AE.
  assert.deepEqual(s.gems.slice(0, 2).map((g) => g.why), ['DD #1', 'AOE #1'])
})

test('a level lower down suggests lower spells: nothing above the level asked', () => {
  const s = suggestSpellSet(REAL, ['SHM', 'ENC', 'NEC'] as never, 20, { kind: 'buff' })
  assert.ok(s.gems.length > 0)
  assert.ok(s.gems.every((g) => g.level <= 20))
})

test('the text: a heading, then one gem a line with its level and line', () => {
  const text = suggestedSetText(
    {
      kind: 'heal',
      label: 'Heals',
      gemCount: 14,
      more: 0,
      gems: [
        { name: 'Superior Healing', level: 30, line: 'Heal line', classes: ['CLR'], why: 'Heal #1' },
        { name: 'Promised Renewal', level: 39, classes: ['CLR'], why: 'HoT #1' }
      ]
    },
    ['CLR', 'SHM'] as never,
    50
  )
  assert.equal(
    text,
    'Suggested heals set, CLR / SHM level 50\n1. Superior Healing (L30) - Heal line\n2. Promised Renewal (L39)'
  )
})

// ---- the compare ---------------------------------------------------------------------------------

function row(name: string, at: { cls: string; level: number }[], extra: Partial<UnlockSpell> = {}): UnlockSpell {
  return { name, at, upgradeCategory: 'heal', ...extra } as UnlockSpell
}

const LADDER = [
  row('Minor Healing', [{ cls: 'CLR', level: 1 }], { line: 'Heal line' }),
  row('Light Healing', [{ cls: 'CLR', level: 4 }], { line: 'Heal line', replaces: [{ name: 'Minor Healing', cls: 'CLR' }] }),
  row('Healing', [{ cls: 'CLR', level: 10 }], { line: 'Heal line', replaces: [{ name: 'Light Healing', cls: 'CLR' }] }),
  row('Greater Healing', [{ cls: 'CLR', level: 20 }], { line: 'Heal line', replaces: [{ name: 'Healing', cls: 'CLR' }] }),
  row('Superior Healing', [{ cls: 'CLR', level: 60 }], {
    line: 'Heal line',
    outOfEra: true,
    replaces: [{ name: 'Greater Healing', cls: 'CLR' }]
  }),
  row('Gate', [{ cls: 'CLR', level: 5 }], { upgradeCategory: 'other' })
]

test('compare: an older rung is named with the newest rung of its line at the level', () => {
  const c = compareSavedSet(['Healing', 'Minor Healing', 'Gate', 'Some Bard Song'], LADDER, { classes: ['CLR'] as never, level: 25 })
  assert.deepEqual(c.older, [
    { have: 'Healing', newest: 'Greater Healing', newestLevel: 20, line: 'Heal line' },
    { have: 'Minor Healing', newest: 'Greater Healing', newestLevel: 20, line: 'Heal line' }
  ])
  // Gate is current; the bard song is no ladder of yours, so it is not counted either way.
  assert.equal(c.current, 1)
})

test('compare: a rung that is already the newest at the level is current; an out-of-era successor is not newer', () => {
  const c = compareSavedSet(['Greater Healing'], LADDER, { classes: ['CLR'] as never, level: 50 })
  assert.deepEqual(c.older, [])
  assert.equal(c.current, 1)
})

test('compare: below the level of the next rung, the saved rung is current', () => {
  const c = compareSavedSet(['Healing'], LADDER, { classes: ['CLR'] as never, level: 15 })
  assert.deepEqual(c.older, [])
  assert.equal(c.current, 1)
})

test('compare: names match case folded (the game file and the wiki can differ in case)', () => {
  const c = compareSavedSet(['light healing'], LADDER, { classes: ['CLR'] as never, level: 25 })
  assert.deepEqual(c.older.map((o) => `${o.have} -> ${o.newest}`), ['light healing -> Greater Healing'])
})

// ---- the side by side (owner, 2026-11-30: "it should try to put the same spells across from each
// other ... and dim them or something so they are more obvious which ones are different") ----------

const gem = (name: string, level = 1): { name: string; level: number } => ({ name, level })
const AT25 = { classes: ['CLR'] as never, level: 25 }
const brief = (p: { kind: string; saved?: string; suggested?: { name: string } }): string =>
  `${p.kind}: ${p.saved ?? '-'} | ${p.suggested?.name ?? '-'}`

test('pairing: the owner\'s A C B K against B C K D, gem order ignored', () => {
  const p = pairSavedWithSuggested(['A', 'C', 'B', 'K'], [gem('B'), gem('C'), gem('K'), gem('D')], LADDER, AT25)
  // Matched rows in the suggestion's order, then yours alone, then the suggestion's alone.
  assert.deepEqual(p.pairs.map(brief), ['same: B | B', 'same: C | C', 'same: K | K', 'yours: A | -', 'suggested: - | D'])
  assert.deepEqual([p.matched, p.older, p.yours, p.suggested, p.total], [3, 0, 1, 1, 4])
  assert.equal(pairingSummary(p), '3 of 4 the same; 1 only in yours; 1 only in the suggestion')
})

test('pairing: case and apostrophes fold; a spell is matched once', () => {
  const p = pairSavedWithSuggested(["torbas' acid blast", 'Gate', 'Gate'], [gem('Torbas Acid Blast'), gem('Gate')], LADDER, AT25)
  assert.deepEqual(p.pairs.map(brief), ["same: torbas' acid blast | Torbas Acid Blast", 'same: Gate | Gate', 'yours: Gate | -'])
})

test('pairing: an older rung sits across from its newer rung, after the same ones, with the upgrade', () => {
  const p = pairSavedWithSuggested(['Healing', 'Gate', 'Minor Healing'], [gem('Greater Healing', 20), gem('Gate', 5)], LADDER, AT25)
  assert.deepEqual(p.pairs.map(brief), ['same: Gate | Gate', 'older: Healing | Greater Healing', 'yours: Minor Healing | -'])
  assert.deepEqual(p.pairs[1].older, { have: 'Healing', newest: 'Greater Healing', newestLevel: 20, line: 'Heal line' })
  // The second older rung of the same line is yours alone, still naming its newer rung.
  assert.equal(p.pairs[2].older?.newest, 'Greater Healing')
  assert.equal(pairingSummary(p), '1 of 2 the same; 1 older rung of a suggested spell; 1 only in yours; 0 only in the suggestion')
})

test('pairing: an exact match wins the gem over an older rung listed before it', () => {
  const p = pairSavedWithSuggested(['Healing', 'Greater Healing'], [gem('Greater Healing', 20)], LADDER, AT25)
  assert.deepEqual(p.pairs.map(brief), ['same: Greater Healing | Greater Healing', 'yours: Healing | -'])
  assert.equal(p.pairs[1].older?.newest, 'Greater Healing')
})

test('pairing: a rank suffix folds; the lower rank is the older one', () => {
  const p = pairSavedWithSuggested(['Clarity', 'Mesmerize III'], [gem('Clarity II', 40), gem('mesmerize')], [], AT25)
  assert.deepEqual(p.pairs.map(brief), ['same: Mesmerize III | mesmerize', 'older: Clarity | Clarity II'])
  assert.deepEqual(p.pairs[1].older, { have: 'Clarity', newest: 'Clarity II', newestLevel: 40 })
})

test('pairing: nothing saved, everything is the suggestion\'s; nothing suggested, everything is yours', () => {
  assert.deepEqual(pairSavedWithSuggested([], [gem('Gate')], LADDER, AT25).pairs.map(brief), ['suggested: - | Gate'])
  const none = pairSavedWithSuggested(['Gate'], [], LADDER, AT25)
  assert.deepEqual(none.pairs.map(brief), ['yours: Gate | -'])
  assert.equal(pairingSummary(none), '0 of 0 the same; 1 only in yours; 0 only in the suggestion')
})

test('saved set choices: the player first, labelled by character when several files have sets', () => {
  const reply: SpellSetFiles = {
    files: [
      { file: 'a.ini', character: 'Other', server: 's', loadout: 1, mtimeMs: 0, sets: [{ slot: 1, name: 'Nukes', gems: [1, null] }] },
      { file: 'b.ini', character: 'Me', server: 's', loadout: 2, mtimeMs: 0, sets: [{ slot: 3, name: 'Buffs', gems: [2] }] }
    ],
    names: { '1': 'Healing', '2': 'Stamina' },
    namesAvailable: true
  }
  const out = savedSetChoices(reply, 'me')
  assert.deepEqual(out.map((c) => c.label), ['Me (loadout 2): Buffs', 'Other (loadout 1): Nukes'])
  assert.deepEqual(out[1].spells, ['Healing'])
  assert.deepEqual(out.map((c) => c.name), ['Buffs', 'Nukes'], "the set's own name, for the diff header")
  assert.deepEqual(savedSetChoices({ ...reply, files: [reply.files[0]] }).map((c) => c.label), ['Nukes'])
  assert.deepEqual(savedSetChoices(null), [])
})

// ---- the spells the player is known to have (owner's review, 2026-11-29) ------------------------

test('known spells: nothing known means nothing flagged', () => {
  assert.equal(knownSpells({}), null)
  const s = suggestSpellSet(REAL, ['WIZ'] as never, 35, { kind: 'damage', known: null })
  assert.ok(s.gems.every((g) => g.seen === undefined))
  assert.equal(s.unseen, undefined)
})

test('known spells: log gems and sets, cast ranks, and only my own saved sets count', () => {
  const known = knownSpells({
    log: { v: 1, memorized: ['Ice Shock'], sets: { nukes: { spells: ['Lava Storm'], observedAt: 0, source: 'saved' } } },
    ranks: { "garrisons mighty mana shock": { key: "garrison's mighty mana shock" } } as never,
    files: {
      files: [
        { file: 'm.ini', character: 'Me', server: 's', loadout: 1, mtimeMs: 0, sets: [{ slot: 1, name: 'x', gems: [7] }] },
        { file: 'o.ini', character: 'Other', server: 's', loadout: 1, mtimeMs: 0, sets: [{ slot: 1, name: 'y', gems: [8] }] }
      ],
      names: { '7': 'Thunderclap', '8': 'Inferno Shock' },
      namesAvailable: true
    },
    me: 'me'
  })
  assert.ok(known !== null)
  const s = suggestSpellSet(REAL, ['WIZ'] as never, 35, { kind: 'damage', known })
  const seen = Object.fromEntries(s.gems.map((g) => [g.name, g.seen]))
  assert.equal(seen['Ice Shock'], true)
  assert.equal(seen['Lava Storm'], true)
  assert.equal(seen['Thunderclap'], true)
  assert.equal(seen["Garrison's Mighty Mana Shock"], true, 'a cast rank counts, apostrophe folded')
  assert.equal(seen['Inferno Shock'], false, "another character's saved set is not my book")
  assert.equal(s.unseen, s.gems.filter((g) => g.seen === false).length)
  assert.match(suggestedSetText(s, ['WIZ'] as never, 35), /Inferno Shock \(L26\) - .* \(not seen in your spellbook\)/)
})

// ---- ranks the log has seen (built 2026-11-30) ---------------------------------------------------
//
// The real Frost Shock and Ice Shock records (their wiki figures), on a ladder fixed here so a data
// pass on spellLines.json cannot move the test: Ice Shock (WIZ 34) replaces Frost Shock (WIZ 24).

const real = (name: string): UnlockSpell => {
  const s = REAL.spells.find((x) => x.name === name)
  assert.ok(s !== undefined, `${name} is in the catalog`)
  return s
}
const FROST = { ...real('Frost Shock'), line: 'Cold DD', replaces: undefined }
const ICE = { ...real('Ice Shock'), line: 'Cold DD', replaces: [{ name: 'Frost Shock', cls: 'WIZ' as const }] }
const COLD = { spells: [FROST, ICE], skills: {} }
const seen = (ranks: Record<string, number>): never =>
  Object.fromEntries(
    Object.entries(ranks).map(([name, rank]) => [name.toLowerCase(), { key: name.toLowerCase(), name, rank, merges: 0, firstAt: 0, lastAt: 0 }])
  ) as never

test('ranks: with none seen, the newer rung is the pick at base', () => {
  const s = suggestSpellSet(COLD, ['WIZ'] as never, 40, { kind: 'damage' })
  assert.deepEqual(s.gems.map((g) => [g.name, g.why, g.rank]), [['Ice Shock', 'DD #1', undefined]])
})

test('ranks: the newer rung keeps the gem even when an older rung at rank IV beats it; the gem says to upgrade', () => {
  const s = suggestSpellSet(COLD, ['WIZ'] as never, 40, { kind: 'damage', ranks: seen({ 'Frost Shock': 4 }) })
  assert.deepEqual(s.gems.map((g) => [g.name, g.why, g.rank, g.line]), [['Ice Shock', 'DD #1', undefined, 'Cold DD']])
  const hint = s.gems[0].upgrade
  assert.deepEqual(hint, { older: 'Frost Shock', rank: 4, side: 'damage' })
  assert.equal(upgradeHintText(s.gems[0].name, hint), 'Older Frost Shock at rank IV hits harder: upgrade Ice Shock')
})

test('ranks: no hint when the older rung at rank II does not beat the newer rung, nor at IV when the newer is IV too', () => {
  const two = suggestSpellSet(COLD, ['WIZ'] as never, 40, { kind: 'damage', ranks: seen({ 'Frost Shock': 2 }) })
  assert.deepEqual(two.gems.map((g) => [g.name, g.why, g.upgrade]), [['Ice Shock', 'DD #1', undefined]])
  const both = suggestSpellSet(COLD, ['WIZ'] as never, 40, { kind: 'damage', ranks: seen({ 'Frost Shock': 4, 'Ice Shock': 4 }) })
  assert.deepEqual(both.gems.map((g) => [g.name, g.why, g.upgrade]), [['Ice Shock', 'DD #1, rank IV seen', undefined]])
})

test('the upgrade hint, by what the older rung does better', () => {
  assert.equal(upgradeHintText('Greater Healing', { older: 'Healing', rank: 5, side: 'heal' }), 'Older Healing at rank V heals more: upgrade Greater Healing')
  assert.equal(upgradeHintText('Shieldskin', { older: 'Shielding', rank: 2, side: 'buff' }), 'Older Shielding at rank II gives more: upgrade Shieldskin')
})

test('the text names the seen rank after a gem, unless ranks are hidden', () => {
  const s = suggestSpellSet(COLD, ['WIZ'] as never, 40, { kind: 'damage', ranks: seen({ 'Ice Shock': 4 }) })
  assert.match(suggestedSetText(s, ['WIZ'] as never, 40), /^1\. Ice Shock \(rank IV\) \(L34\) - Cold DD$/m)
  assert.match(suggestedSetText(s, ['WIZ'] as never, 40, false), /^1\. Ice Shock \(L34\) - Cold DD$/m)
})

test('ranks: an observed rank I is base, and says nothing', () => {
  const s = suggestSpellSet(COLD, ['WIZ'] as never, 40, { kind: 'damage', ranks: seen({ 'Ice Shock': 1 }) })
  assert.deepEqual(s.gems.map((g) => [g.name, g.why, g.rank]), [['Ice Shock', 'DD #1', undefined]])
})

test('ranks: the compare names an upgraded older rung as older, with the upgrade hint when it beats the newer one', () => {
  const at = { classes: ['WIZ'] as never, level: 40 }
  const beats = compareSavedSet(['Frost Shock'], COLD.spells, { ...at, ranks: seen({ 'Frost Shock': 4 }) })
  assert.deepEqual(beats.older, [
    { have: 'Frost Shock', newest: 'Ice Shock', newestLevel: 34, line: 'Cold DD', upgrade: { older: 'Frost Shock', rank: 4, side: 'damage' } }
  ])
  assert.equal(beats.current, 0)
  const lost = compareSavedSet(['Frost Shock'], COLD.spells, { ...at, ranks: seen({ 'Frost Shock': 2 }) })
  assert.deepEqual(lost.older.map((o) => [`${o.have} -> ${o.newest}`, o.upgrade]), [['Frost Shock -> Ice Shock', undefined]])
})

test('ranks: a buff names its rank only where the rank moved its value (a percent stat has no rate)', () => {
  // Greater Shielding lasts until death: the Permanent set's (fork #15).
  const stat = suggestSpellSet({ spells: [real('Greater Shielding')], skills: {} }, ['WIZ'] as never, 50, {
    kind: 'permanent',
    ranks: seen({ 'Greater Shielding': 4 })
  })
  assert.match(stat.gems[0].why, /, rank IV seen$/)
  assert.equal(stat.gems[0].rank, 4)
  // A run-speed buff (Alacrity's haste was the percent here until short buffs left the Buff set, 2026-12-01).
  const speed = suggestSpellSet({ spells: [real('Spirit of Wolf')], skills: {} }, ['DRU'] as never, 50, {
    kind: 'buff',
    ranks: seen({ 'Spirit of Wolf': 4 })
  })
  assert.equal(speed.gems.length, 1)
  assert.doesNotMatch(speed.gems[0].why, /rank/)
  assert.equal(speed.gems[0].rank, undefined)
})

// ---- the Undead box (owner, 2026-11-30: "Maybe a checkbox for undead since someone could go to
// unrest and then lower guk right?") ---------------------------------------------------------------

test('undead: off by default, undead-only nukes are left out; ticked, they compete on their figures', () => {
  const off = suggestSpellSet(REAL, ['CLR'] as never, 50, { kind: 'damage' })
  assert.ok(!off.gems.some((g) => g.name === 'Banish Undead'))
  assert.ok(off.gems.every((g) => !g.why.includes('undead only')))
  const on = suggestSpellSet(REAL, ['CLR'] as never, 50, { kind: 'damage', undead: true })
  const banish = on.gems.find((g) => g.name === 'Banish Undead')
  assert.ok(banish !== undefined, 'Banish Undead is suggested with the box ticked')
  // It out-hits every general nuke, so it is DD #1 once the box lets it compete.
  assert.equal(banish.why, 'DD #1, undead only')
  assert.equal(on.gems[0].name, 'Banish Undead')
})

test('undead: the box changes nothing for heals', () => {
  const off = suggestSpellSet(REAL, ['CLR'] as never, 50, { kind: 'heal' })
  const on = suggestSpellSet(REAL, ['CLR'] as never, 50, { kind: 'heal', undead: true })
  assert.deepEqual(on.gems.map((g) => g.name), off.gems.map((g) => g.name))
})

test('known spells: a saved set counts by name AND server (the alias in play reads the original\'s file)', () => {
  const files = {
    files: [
      { file: 'orig-s.ini', character: 'Orig', server: 'S', loadout: 1, mtimeMs: 0, sets: [{ slot: 1, name: 'x', gems: [7] }] },
      { file: 'orig-t.ini', character: 'Orig', server: 'T', loadout: 1, mtimeMs: 0, sets: [{ slot: 1, name: 'y', gems: [8] }] }
    ],
    names: { '7': 'Thunderclap', '8': 'Inferno Shock' },
    namesAvailable: true
  }
  // the caller passes the PRIMARY's name (primaryName of the alias-aware character), as the game's files carry it
  const known = knownSpells({ files, me: 'orig', server: 's' })
  assert.ok(known !== null)
  assert.equal(known.names.has('thunderclap'), true)
  assert.equal(known.names.has('inferno shock'), false, 'the same name on another server is not this book')
  assert.equal(knownSpells({ files, me: 'orig', server: 'nowhere' }), null)
})

test('isKnown: a cast rank key does not cover another rank, and an apostrophe folds with the log\'s backtick', () => {
  const ranked = knownSpells({ ranks: { cannibalize: { key: 'cannibalize' } } as never })
  assert.ok(ranked !== null)
  assert.equal(isKnown('Cannibalize V', ranked), true)
  assert.equal(isKnown('Cannibalize III', ranked), false, 'the numeral is the rank the key keeps; another rank is not seen')
  const scribed = knownSpells({ scribed: ['Fire Spiral of Al`Kabor'] })
  assert.ok(scribed !== null)
  assert.equal(isKnown("Fire Spiral of Al'Kabor", scribed), true)
})
