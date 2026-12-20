// THE LOADOUT TAB FOLDED INTO THE SUGGESTED SET (src/shared/spellSetBuffSide.ts and the figures and
// Simulate upgrade in src/shared/spellSetSuggest.ts; fork #13, owner 2026-11-30: "to me loadout and
// spell set should be combined into 1 no? ... just incorporate things from loadout that are missing
// into the new Spell sets").
//
// THE CLAIM UNDER TEST: what the Loadout tab had is in the one suggestion. Pet buffs are a set of
// their own and never a Buffs gem; a group-mate's buffs join the pool and are listed by caster, never
// as your gems; the buff and pet sets carry the stacking tally, the left-out list and the totals of
// the gems shown; a cast gem carries its figures; Simulate upgrade moves figures and totals and never
// the picks; the overlay never receives the Pet set.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import {
  BUFF_KEEP_MINUTES,
  ILLUSION_MIN_WORTH,
  buffKeepFloorMs,
  hasPermanentBuffs,
  hasPetBuffs,
  isPermanentBuff
} from '../src/shared/spellSetBuffSide'
import { durationMsAt } from '../src/shared/spellMetrics'
import { DEFAULT_STAT_WEIGHTS, loadoutCandidates } from '../src/shared/spellLoadout'
import { isUtilityBuff } from '../src/shared/spellLineRef'
import { spellSetOverlayPayload } from '../src/shared/spellSetOverlay'
import { suggestedSetName } from '../src/shared/spellSetsEdit'
import {
  SUGGEST_PANE_KINDS,
  gemFiguresText,
  suggestPaneKinds,
  suggestSpellSet,
  suggestStackNames
} from '../src/shared/spellSetSuggest'
import type { PartyMember } from '../src/shared/spellParty'
import type { SpellDbFile } from '../src/shared/types'
import spellsJson from '../src/main/data/spells.json' with { type: 'json' }

const REAL = buildLevelUnlocks()
const NEC_TRIO = ['MNK', 'NEC', 'WAR'] as never
const SHAMAN_TRIO = ['SHM', 'WAR', 'MNK'] as never
const GROUP: PartyMember[] = [{ name: 'Bob', classes: ['SHM'] }]
const petNames = new Set(REAL.spells.filter((s) => /^(summoned )?pet$/i.test(s.targetType?.trim() ?? '')).map((s) => s.name))

test('the chips: Buffs, Permanent when the classes have one, Heals, Combat, then Pet only when the classes have a pet buff', () => {
  assert.deepEqual(SUGGEST_PANE_KINDS.map((k) => k.label), ['Buffs', 'Permanent', 'Heals', 'Combat', 'Pet'])
  assert.deepEqual(suggestPaneKinds(false).map((k) => k.kind), ['buff', 'heal', 'damage'])
  assert.deepEqual(suggestPaneKinds(true, true).map((k) => k.kind), ['buff', 'permanent', 'heal', 'damage', 'pet'])
  assert.deepEqual(suggestPaneKinds(false, true).map((k) => k.kind), ['buff', 'permanent', 'heal', 'damage'])
  assert.equal(hasPetBuffs(REAL.spells, NEC_TRIO, 22), true)
  assert.equal(hasPetBuffs(REAL.spells, ['CLR'] as never, 50), false)
  assert.equal(hasPetBuffs(REAL.spells, [], 50), false)
})

test('pet: a necromancer trio at 22 gets pet buffs as their own set, and never as a Buffs gem', () => {
  const pet = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'pet' })
  assert.equal(pet.label, 'Pet')
  assert.ok(pet.gems.length > 0, 'a pet buff to suggest')
  for (const g of pet.gems) assert.ok(petNames.has(g.name), `${g.name} lands on a pet`)
  const buffs = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'buff' })
  for (const g of buffs.gems) assert.ok(!petNames.has(g.name), `${g.name} is not a pet buff`)
  assert.ok(pet.buffs !== undefined, 'the pet set carries its stacking tally and totals')
})

test('buffs and pet carry the stacking tally, the left-out list and the totals; heals and combat do not', () => {
  const s = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff' })
  assert.ok(s.buffs !== undefined)
  assert.ok(['exact', 'mixed', 'flagged'].includes(s.buffs.certainty))
  assert.ok(s.buffs.read.total >= s.gems.length)
  assert.ok(
    s.buffs.left.every((r) => r.beatenBy.length > 0 || (r.reason ?? '').length > 0),
    'every buff left out names what beat it, or why the Buff set does not keep it'
  )
  assert.ok(s.buffs.totals.rows.length > 0)
  assert.deepEqual(s.buffs.group, [], 'no group, no group blocks')
  assert.equal(suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'heal' }).buffs, undefined)
  assert.equal(suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'damage' }).buffs, undefined)
})

test('the totals add up the gems shown, not the ones that did not fit', () => {
  const three = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff', gems: 3 })
  const from = new Set(three.buffs?.totals.rows.flatMap((r) => r.from))
  assert.ok(from.size > 0)
  for (const name of from) assert.ok(three.gems.some((g) => g.name === name), `${name} is one of the three gems`)
})

test('the group: a group-mate adds what they can put on you, by caster, and none of it is your gem', () => {
  const solo = suggestSpellSet(REAL, ['WAR'] as never, 30, { kind: 'buff' })
  const grouped = suggestSpellSet(REAL, ['WAR'] as never, 30, { kind: 'buff', party: GROUP })
  assert.deepEqual(grouped.gems.map((g) => g.name), solo.gems.map((g) => g.name), 'a warrior casts no buffs either way')
  const bob = grouped.buffs?.group.find((g) => g.caster === 'Bob')
  assert.ok(bob !== undefined && bob.gems.length > 0, "Bob's buffs are listed under Bob")
  for (const g of bob.gems) assert.ok(!isUtilityBuff(g), `${g.name} is not a situational buff`)
  assert.ok((grouped.buffs?.totals.rows.length ?? 0) > 0, "the totals count the group's buffs")
  assert.ok(grouped.buffs?.left.every((r) => Array.isArray(r.casters)), 'with a group, a left-out buff says who casts it')
  // The pet set takes no group: a group-mate's buff never lands on your pet.
  const pet = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'pet', party: GROUP })
  assert.deepEqual(pet.buffs?.group, [])
})

test('the group: a buff both you and a group-mate cast is your gem, and says who else could', () => {
  const s = suggestSpellSet(REAL, ['SHM'] as never, 30, { kind: 'buff', party: GROUP })
  assert.ok(s.gems.length > 0)
  assert.ok(s.gems.some((g) => g.alsoBy?.includes('Bob')), 'a shared buff names Bob as able to cast it too')
  assert.ok(!s.buffs?.group.some((g) => g.gems.some((x) => s.gems.some((m) => m.name === x.name))), 'listed once')
})

test('the stacking question asks about the group-mates\' buffs too', () => {
  const solo = new Set(suggestStackNames(REAL.spells, ['WAR'] as never, 30))
  const grouped = suggestStackNames(REAL.spells, ['WAR'] as never, 30, GROUP)
  assert.ok(grouped.some((n) => !solo.has(n)))
})

test('figures: a combat gem from a table carries dmg, dps and mana; a heal gem carries healing', () => {
  const combat = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'damage' })
  const first = combat.gems[0]
  assert.ok(first.figures !== undefined && first.figures.heal === false)
  assert.match(gemFiguresText(first.figures), /^\d+ dmg · \d+ dps · \d+ mana$/)
  const heals = suggestSpellSet(REAL, ['CLR'] as never, 50, { kind: 'heal' })
  assert.ok(heals.gems.length > 0)
  for (const g of heals.gems) {
    assert.ok(g.figures?.heal === true, `${g.name} carries healing figures`)
    assert.match(gemFiguresText(g.figures), / heal · .* hps · /)
  }
  assert.equal(gemFiguresText({ heal: false }), '- dmg · - dps · - mana', 'nothing stated reads as a dash')
})

test('simulate upgrade: the picks do not move; the figures and the totals do', () => {
  const base = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'damage' })
  const sim = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'damage', simulate: 5 })
  assert.deepEqual(sim.gems.map((g) => [g.name, g.why]), base.gems.map((g) => [g.name, g.why]))
  assert.ok((sim.gems[0].figures?.amount ?? 0) > (base.gems[0].figures?.amount ?? 0), 'the top nuke hits harder at rank V')
  const b0 = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff' })
  const b10 = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff', simulate: 10 })
  assert.deepEqual(b10.gems.map((g) => g.name), b0.gems.map((g) => g.name))
  const str = (s: typeof b0): number => s.buffs?.totals.rows.find((r) => r.key === 'STR' && !r.percent)?.amount ?? 0
  assert.ok(str(b10) > str(b0), 'the STR total grows with the rank')
  const speed = (s: typeof b0): number => s.buffs?.totals.rows.find((r) => r.key === 'MOVEMENT_SPEED')?.amount ?? 0
  assert.ok(speed(b0) > 0)
  assert.equal(speed(b10), speed(b0), 'a percent (run speed) does not move with rank')
})

test('the overlay never receives the Pet set', () => {
  const pet = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'pet' })
  const buff = suggestSpellSet(REAL, NEC_TRIO, 22, { kind: 'buff' })
  const payload = spellSetOverlayPayload(['MNK', 'NEC', 'WAR'] as never, 22, [buff, pet])
  assert.deepEqual(Object.keys(payload.sets).sort(), ['buff', 'damage', 'heal'])
  assert.equal(payload.sets.buff.gems.length, buff.gems.length)
})

test('the Loadout view is retired: no tab, and a stored spellLoadout opens Spell sets', () => {
  // Read out of the source (areaMemory.test.mts's way): appViews.ts reads a vite define and cannot be
  // imported under plain node.
  const src = readFileSync(new URL('../src/renderer/src/appViews.ts', import.meta.url), 'utf8')
  assert.match(src, /RETIRED_VIEWS[^=]*= \{[^}]*spellLoadout: 'spellLines'/, 'a stored spellLoadout lands on spellLines')
  assert.doesNotMatch(src, /\| 'spellLoadout'/, 'not a View any more')
  assert.match(src, /\['spells', 'spellUpgrades', 'spellLines', 'spellCopytext'\] as const/, 'the tab bar: Spellbook, Upgrades, Spell sets, Spell copytext')
  assert.match(src, /RETIRED_VIEWS\[stored\]/, 'the remembered Spells tab is mapped too')
})

test("the player's conflict map reaches the buff side: a pair the logs show blocking splits, and the loser is left out", () => {
  const plain = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff' })
  const names = plain.gems.map((g) => g.name)
  assert.ok(names.includes('Agility') && names.includes('Spirit of Bih`Li'), 'both stand without the map')
  const pair = new Set(['Agility', 'Spirit of Bih`Li'])
  const seen = { size: 1, has: (a: { name: string }, b: { name: string }) => a.name !== b.name && pair.has(a.name) && pair.has(b.name) }
  const s = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff', seen })
  const kept = s.gems.filter((g) => pair.has(g.name)).map((g) => g.name)
  assert.equal(kept.length, 1, 'one of the two keeps its gem')
  const loser = [...pair].find((n) => !kept.includes(n))
  assert.ok(s.buffs?.left.some((r) => r.name === loser && r.beatenBy === kept[0]), `${String(loser)} is left out, beaten by ${kept[0]}`)
})

// ---- THE BUFF SET IS WHAT YOU PUT UP AND KEEP (owner, 2026-12-01, the WAR/MNK/SHM set at 50: "these
// suggestions are showing buffs are that are not as long lived and are more like combat buffs to me";
// "form of the bear is also sort of, useless bedcause it only gives 1 hp or whatever") ----------------

const MIN = 60_000

test('duration at the level: the client formula, else the page; permanent lasts; nothing stated is unknown', () => {
  assert.equal(durationMsAt({ formula: 9, value: 110 }, 660_000, 50), 11 * MIN, 'Alacrity: 110 ticks at 50')
  assert.equal(durationMsAt({ formula: 10, value: 205 }, 960_000, 50), 16 * MIN, 'Chloroplast: 160 ticks at 50')
  assert.equal(durationMsAt({ formula: 3, value: 360 }, 2_160_000, 4), 12 * MIN, 'a stat buff at 4: level x 30 ticks')
  assert.equal(durationMsAt({ formula: 3, value: 360 }, 2_160_000, 50), 36 * MIN, 'its cap from 12 on')
  assert.equal(durationMsAt({ formula: 50, value: 0 }, undefined, 50), Number.POSITIVE_INFINITY, 'Rage: permanent')
  assert.equal(durationMsAt(undefined, 960_000, 50), 16 * MIN, 'no spell file: the page')
  assert.equal(durationMsAt({ formula: 3600, value: 0 }, 21_600_000, 50), 21_600_000, 'a formula not read: the page')
  assert.equal(durationMsAt(undefined, null, 50), undefined)
})

test('the floor: 20 minutes from level 10, two minutes a level below it', () => {
  assert.equal(BUFF_KEEP_MINUTES, 20)
  assert.equal(buffKeepFloorMs(50), 20 * MIN)
  assert.equal(buffKeepFloorMs(10), 20 * MIN)
  assert.equal(buffKeepFloorMs(4), 8 * MIN, 'a level-4 stat buff lasts 12 minutes: still a buff')
  assert.equal(buffKeepFloorMs(0), 2 * MIN)
})

test('WAR/MNK/SHM at 50: haste and regen leave Buffs as short, with the minutes, and stay in Combat', () => {
  const s = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff' })
  const names = s.gems.map((g) => g.name)
  for (const g of names) {
    const ms = REAL.spells.find((x) => x.name === g)?.durationMs
    assert.ok(ms === undefined || ms >= 20 * MIN, `${g} lasts 20 minutes or more`)
  }
  for (const kept of ['Talisman of Altuna', 'Strength', 'Guardian', 'Spirit of Bih`Li', 'Resist Magic']) {
    assert.ok(names.includes(kept), `${kept} is a buff you keep up`)
  }
  // Rage lasts until death (fork #15): the Permanent set's, beside the same stacking solve.
  assert.ok(!names.includes('Rage'))
  assert.ok(suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'permanent' }).gems.some((g) => g.name === 'Rage'))
  const left = new Map(s.buffs?.left.map((r) => [r.name, r] as const))
  assert.equal(left.get('Alacrity')?.reason, 'short: 11 min')
  assert.equal(left.get('Chloroplast')?.reason, 'short: 16 min')
  assert.equal(left.get('Alacrity')?.beatenBy, '', 'nothing beat it')
  const combat = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'damage' })
  const why = new Map(combat.gems.map((g) => [g.name, g.why] as const))
  assert.equal(why.get('Alacrity'), 'Haste')
  assert.equal(why.get('Chloroplast'), 'Regen')
})

test('the client formula decides at the level asked: a view saying Alacrity lasts 30 minutes keeps it', () => {
  const alacrity = REAL.spells.find((x) => x.name === 'Alacrity')
  assert.ok(alacrity !== undefined)
  const view = (f: number, v: number): never =>
    ({ id: 170, name: 'Alacrity', goodEffect: true, targetType: 5, buffDurationFormula: f, buffDuration: v, isBardSong: false, unstackableDot: false, effects: [] }) as never
  const one = { spells: [alacrity], skills: {} }
  const short = suggestSpellSet(one, ['ENC'] as never, 50, { kind: 'buff', views: new Map([['Alacrity', view(9, 110)]]) })
  assert.deepEqual(short.gems, [])
  const long = suggestSpellSet(one, ['ENC'] as never, 50, { kind: 'buff', views: new Map([['Alacrity', view(5, 300)]]) })
  assert.deepEqual(long.gems.map((g) => g.name), ['Alacrity'])
})

test('Form of the Bear: an illusion whose stats are a rider (WIS +5, 1 HP a tick) takes no Buff gem', () => {
  for (const level of [30, 50]) {
    const s = suggestSpellSet(REAL, ['SHM'] as never, level, { kind: 'buff', gems: 99 })
    assert.ok(!s.gems.some((g) => g.name === 'Form of the Bear'), `not a gem at ${String(level)}, however many gems`)
    const r = s.buffs?.left.find((x) => x.name === 'Form of the Bear')
    assert.equal(r?.reason, 'illusion, small: WIS +5, HP regen +1')
  }
  const bear = loadoutCandidates(REAL.spells, ['SHM'] as never, DEFAULT_STAT_WEIGHTS, { level: 50 }).find((c) => c.name === 'Form of the Bear')
  assert.ok(bear !== undefined && bear.score < ILLUSION_MIN_WORTH, 'its figures are right; its worth is a rider')
  assert.deepEqual(bear.grants.map((g) => [g.key, g.amount]), [['WIS', 5], ['HP_REGEN', 1]])
})

test('an illusion worth a buff stays: Lich for a necromancer, a wolf form for a druid (both permanent: the Permanent set)', () => {
  const nec = suggestSpellSet(REAL, ['NEC'] as never, 50, { kind: 'permanent' })
  assert.ok(nec.gems.some((g) => g.name === 'Lich'), 'Lich: 20 mana a tick')
  const dru = suggestSpellSet(REAL, ['DRU'] as never, 50, { kind: 'permanent', gems: 99 })
  assert.ok(dru.gems.some((g) => /Wolf/.test(g.name)), 'a wolf form: run speed and attack')
})

test("the rule is the Buff set's: the Pet set keeps a short pet buff", () => {
  const pet = suggestSpellSet(REAL, ['MAG'] as never, 30, { kind: 'pet', gems: 99 })
  assert.ok(pet.gems.some((g) => g.name === 'Expedience'), 'Expedience (12 minutes) on the pet')
  assert.ok(!pet.buffs?.left.some((r) => r.reason !== undefined))
})

// THE PERMANENT SET (fork #15, TrukkD 2026-12-02): "a new Suggested Set called "Permanent Buffs" ...
// all the permanent buffs that are usually cast only after a death"; "they are recommended over other
// non permanent buffs that should be applied in a 14 spell slot quick buff blast". One solve, split:
// a permanent buff is a Permanent gem and never a Buffs gem.

const permNames = new Set(REAL.spells.filter((s) => s.permanent === true).map((s) => s.name))

test('the catalog marks the self buffs the page calls Permanent (less the NPC-only Fire Elemental Aura), and nothing timed', () => {
  // Intent kept: the mark is exactly the page's word, counted by a second route (the raw scrape's `durationText`
  // over the rows the catalog lists), not a count of rows that moves with each delta (61, then 64 on 2026-12-12).
  const listed = new Set(REAL.spells.map((s) => s.name))
  const pageSays = new Set((spellsJson as SpellDbFile).spells.filter((s) => listed.has(s.name) && /permanent/i.test(s.durationText ?? '')).map((s) => s.name))
  assert.deepEqual([...permNames].sort(), [...pageSays].sort())
  assert.ok(permNames.size >= 55, `only ${String(permNames.size)} permanent buffs`)
  for (const n of ['Yaulp', 'Rage', 'Divine Might', 'Valor of Marr', 'Instrument of Nife', 'Thistlecoat', 'Arch Shielding']) {
    assert.ok(permNames.has(n), `${n} is permanent`)
  }
  for (const n of ['Shield of Thistles', 'Spirit of Wolf', 'Inner Fire', 'Strength']) assert.ok(!permNames.has(n), `${n} is timed`)
})

test('permanent: the client formula wins where a spell file answered, else the page', () => {
  const rage = REAL.spells.find((s) => s.name === 'Rage')
  const cand = loadoutCandidates(REAL.spells, ['SHM'] as never, DEFAULT_STAT_WEIGHTS, { level: 50 }).find((c) => c.name === 'Rage')
  assert.ok(cand !== undefined && rage !== undefined)
  assert.equal(isPermanentBuff(cand, rage, 50), true, 'the page says Permanent')
  const view = (formula: number, value: number) => ({ ...cand, view: { buffDurationFormula: formula, buffDuration: value, effects: [] } }) as never
  assert.equal(isPermanentBuff(view(50, 0), rage, 50), true, 'formula 50 is permanent')
  assert.equal(isPermanentBuff(view(3, 270), rage, 50), false, 'a finite client formula overrules the page')
})

test('the Permanent chip shows for a class with a permanent buff of its own, not for a warrior', () => {
  assert.equal(hasPermanentBuffs(REAL.spells, SHAMAN_TRIO, 50), true)
  assert.equal(hasPermanentBuffs(REAL.spells, ['PAL', 'CLR', 'DRU'] as never, 45), true)
  assert.equal(hasPermanentBuffs(REAL.spells, ['WAR'] as never, 50), false)
  assert.equal(hasPermanentBuffs(REAL.spells, [], 50), false)
})

test('the Permanent chip reads the client rows the split reads: a buff the spell file makes permanent shows the chip', () => {
  // Review 2026-12-03: the split put such a buff under Permanent only, while the chip read the page
  // alone and stayed hidden, so the buff was shown nowhere (Illusion: Dark Elf, formula 50, page 36 min).
  const alacrity = REAL.spells.find((x) => x.name === 'Alacrity')
  assert.ok(alacrity !== undefined && alacrity.permanent !== true, 'the page gives Alacrity a time')
  const view = { id: 170, name: 'Alacrity', goodEffect: true, targetType: 5, buffDurationFormula: 50, buffDuration: 0, isBardSong: false, unstackableDot: false, effects: [] } as never
  assert.equal(hasPermanentBuffs([alacrity], ['ENC'] as never, 50), false, 'the page alone: no chip')
  assert.equal(hasPermanentBuffs([alacrity], ['ENC'] as never, 50, new Map([['Alacrity', view]])), true, 'formula 50: the chip')
  const perm = suggestSpellSet({ spells: [alacrity], skills: {} }, ['ENC'] as never, 50, { kind: 'permanent', views: new Map([['Alacrity', view]]) })
  assert.deepEqual(perm.gems.map((g) => g.name), ['Alacrity'], '…and the Permanent set holds it')
})

for (const [classes, level] of [[SHAMAN_TRIO, 50], [['PAL', 'CLR', 'DRU'] as never, 45], [['ENC', 'WIZ', 'MAG'] as never, 40]] as const) {
  test(`${(classes as string[]).join('/')} at ${String(level)}: Buffs holds no permanent buff; Permanent holds only them`, () => {
    const buffs = suggestSpellSet(REAL, classes, level, { kind: 'buff' })
    const perm = suggestSpellSet(REAL, classes, level, { kind: 'permanent' })
    assert.equal(perm.label, 'Permanent')
    assert.ok(perm.gems.length > 0, 'a permanent buff to suggest')
    for (const g of buffs.gems) assert.ok(!permNames.has(g.name), `${g.name} is not a Buffs gem`)
    for (const g of perm.gems) assert.ok(permNames.has(g.name), `${g.name} is permanent`)
    for (const r of buffs.buffs?.left ?? []) assert.ok(!permNames.has(r.name), `${r.name} is not on Buffs' left-out list`)
    for (const r of perm.buffs?.left ?? []) assert.ok(permNames.has(r.name), `${r.name} is on Permanent's left-out list`)
    assert.ok(perm.buffs !== undefined && perm.buffs.group.length === 0)
  })
}

test('one solve: the two sets together are what the stacking solver keeps, with nothing in both', () => {
  const buffs = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'buff', gems: 60 })
  const perm = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'permanent', gems: 60 })
  const b = new Set(buffs.gems.map((g) => g.name))
  for (const g of perm.gems) assert.ok(!b.has(g.name))
  assert.ok(perm.gems.some((g) => g.name === 'Rage'), 'Rage, the reporter\'s example, is a Permanent gem')
  // A buff Rage beats in the stacking contest is left out of Buffs, named with what beat it.
  const left = buffs.buffs?.left.find((r) => r.beatenBy === 'Rage')
  assert.ok(left === undefined || !b.has(left.name))
})

test('the group: what a group-mate keeps up on you sits with Buffs, never with Permanent', () => {
  const perm = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'permanent', party: GROUP })
  assert.equal(perm.buffs?.group.length, 0)
})

test('the overlay never receives the Permanent set; a saved Permanent set is named Perm', () => {
  const perm = suggestSpellSet(REAL, SHAMAN_TRIO, 50, { kind: 'permanent' })
  const payload = spellSetOverlayPayload(SHAMAN_TRIO, 50, [perm])
  assert.deepEqual(Object.keys(payload.sets).sort(), ['buff', 'damage', 'heal'])
  for (const k of ['buff', 'damage', 'heal'] as const) assert.equal(payload.sets[k].gems.length, 0)
  assert.equal(suggestedSetName([], ['SHM', 'WAR', 'MNK'] as never, 'permanent'), 'SH/WR/MK:Perm')
})
