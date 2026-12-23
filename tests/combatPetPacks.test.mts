// ONE PLAYER'S PETS IN ONE BAR, "Malkil's Pets" (owner, 2026-12-02; requirements/meter-pet-split.md),
// pinned on the synthetic meter fixture: shared/combatPetPacks.ts and the row builder that applies it
// in each of the three pet layouts (petRows.meterPanel / groupedPanel).
//
// What is worth pinning:
//   * OFF IS TODAY: with the switch off, every panel over every fixture is the one built before the
//     switch existed, at level 1 and at every drill, in every layout.
//   * ONE PET STAYS ITSELF: an owner with 0 or 1 pet in the list builds the same rows switched on.
//   * TWO OR MORE TAKE ONE ROW: named for the owner, figures summed, nothing moved or lost, and the
//     row's drill lists each pet, whose own drill has the pack as its parent.
//   * WHOSE: your `pet` rows go under your character's name, a group mate's `allyPet` rows under
//     theirs; a pet with no known owner is never packed.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cat, skill, source, PET, YOU, ENTITIES } from './combatMeterFixture.mts'
import { OWN_PETS_ID, allyPetsId, isPetPackId, masterOfPet, petsByMaster } from '../src/shared/combatPetGroups'
import { packPets, petsLabel, type PetPackOpts } from '../src/shared/combatPetPacks'
import { rankByRate } from '../src/shared/meterRank'
import {
  groupedPanel,
  meterPanel,
  meterSources,
  nestedRows,
  panelRate,
  panelTotals,
  type MeterPanel
} from '../src/renderer/src/features/combat/petRows'
import { formatDrillText, formatSegmentText } from '../src/renderer/src/features/combat/copyText'
import { kindSuffix } from '../src/renderer/src/overlay/meterBars'
import type { SegmentView, SourceView } from '../src/shared/combat'

function dealt(id: string, name: string, kind: SourceView['kind'], total: number): SourceView {
  return source(id, name, kind, [cat('melee', [skill('Melee', { total, hits: 10, max: total })])])
}

const ON: PetPackOpts = { selfName: 'Malkil' }
const PET2 = dealt('pet:8', 'Jaber', 'pet', 3000)
const PET3 = dealt('pet:9', 'Gonekn', 'pet', 500)
const BOB = dealt('member:bob', 'Bob', 'member', 4000)
const ZOB = dealt('allypet:bob:zobaner', 'Pet (Zobaner) - Bob', 'allyPet', 2000)
const ZOB2 = dealt('allypet:bob:kabn', 'Pet (Kabn) - Bob (guessed)', 'allyPet', 1500)
const KYLE = dealt('member:kyle', 'Kyle', 'member', 5000)
const STRAY = dealt('allypet:nobody:wolf', 'Pet (a wolf) - Nobody', 'allyPet', 500)
const STRAY2 = dealt('allypet:nobody:bear', 'Pet (a bear) - Nobody', 'allyPet', 700)
const LOST = dealt('member:xabantik', 'Pet (Xabantik) - owner unknown', 'other', 900)
const LOST2 = dealt('member:jasekab', 'Pet (Jasekab) - owner unknown', 'other', 800)

/** The fixtures today's tests stand on, plus the pet shapes this feature reads. */
const FIXTURES: SourceView[][] = [
  ENTITIES,
  [YOU],
  [PET],
  [PET, YOU, KYLE, BOB, ZOB, STRAY, LOST],
  [PET, PET2, YOU, KYLE],
  [PET, PET2, PET3, YOU, BOB, ZOB, ZOB2, STRAY, STRAY2, LOST, LOST2],
  [PET, PET2]
]

const LAYOUTS = [
  { name: 'nested', combine: true, grouped: false },
  { name: 'separate', combine: false, grouped: false },
  { name: 'grouped', combine: false, grouped: true }
] as const

type Layout = (typeof LAYOUTS)[number]

function panel(list: SourceView[], l: Layout, drill: string | null, pack: PetPackOpts | null): MeterPanel {
  return groupedPanel(meterPanel(list, l.combine, drill === null ? null : { entityId: drill }, { pack }), l.grouped)
}

/** `meterPanel` as it was before the switch (main_community 2026-12-02), frozen here so "off is
 *  today" is checked against today's code rather than against the new code with `null` passed.
 *  Level 1 takes the DPS ranking of 2026-12-08 (shared/meterRank.ts), which is not the switch's;
 *  nesting takes every owner's pets of 2026-12-14 (combatPetGroups.petsByMaster), not only yours. */
function builtBefore(entities: SourceView[], combine: boolean, drill: string | null): MeterPanel {
  const subject = drill === null ? undefined : entities.find((e) => e.id === drill)
  if (!subject) return { level: 1, sources: rankByRate(meterSources(entities, combine)) }
  const owned = combine ? petsByMaster(entities) : new Map<string, SourceView[]>()
  const pets = owned.get(subject.id) ?? []
  const master = masterOfPet(owned, subject.id)
  const parent = master === null ? null : (entities.find((e) => e.id === master) ?? null)
  return { level: 2, subject, parent, pets, rows: nestedRows(subject, pets) }
}

function idsOf(list: SourceView[]): string[] {
  return [...list.map((s) => s.id), 'nothing:here']
}

function level1(p: MeterPanel): SourceView[] {
  assert.equal(p.level, 1)
  return p.level === 1 ? p.sources : []
}

function sum(xs: number[]): number {
  return xs.reduce((n, x) => n + x, 0)
}

test('the name: "<Owner>\'s Pets", a trailing s still takes \'s, your own before your name is known', () => {
  assert.equal(petsLabel('Malkil'), "Malkil's Pets")
  assert.equal(petsLabel('Zobanes'), "Zobanes's Pets")
  assert.equal(petsLabel('  Malkil '), "Malkil's Pets")
  assert.equal(petsLabel(null), 'Your Pets')
  assert.equal(petsLabel(''), 'Your Pets')
})

test('switched off, every panel over every fixture is the one built before the switch, in every layout', () => {
  for (const list of FIXTURES) {
    assert.equal(packPets(list, null).sources, list)
    for (const l of LAYOUTS) {
      for (const drill of [null, ...idsOf(list)]) {
        const before = groupedPanel(builtBefore(list, l.combine, drill), l.grouped)
        assert.deepEqual(panel(list, l, drill, null), before, `${l.name} drill ${String(drill)}`)
      }
    }
  }
})

test('0 or 1 pet per owner: switched on builds the same rows (one pet keeps its own name)', () => {
  for (const list of [ENTITIES, [YOU], [PET], [PET, YOU, KYLE, BOB, ZOB, STRAY, LOST]]) {
    assert.equal(packPets(list, ON).sources, list)
    for (const l of LAYOUTS) {
      for (const drill of [null, ...idsOf(list)]) {
        assert.deepEqual(panel(list, l, drill, ON), panel(list, l, drill, null), `${l.name} drill ${String(drill)}`)
      }
    }
  }
})

test('Its own bar, two pets of yours: one "Malkil\'s Pets" bar, figures summed, nothing lost', () => {
  const rows = level1(panel([PET, PET2, YOU, KYLE], LAYOUTS[1], null, ON))
  assert.deepEqual(rows.map((r) => r.name), ["Malkil's Pets", 'You', 'Kyle'])
  const pets = rows[0]
  assert.equal(pets.id, OWN_PETS_ID)
  assert.equal(pets.kind, 'pet')
  assert.equal(pets.total, PET.total + PET2.total)
  assert.equal(pets.dps, PET.dps + PET2.dps)
  assert.equal(pets.hits, PET.hits + PET2.hits)
  assert.equal(pets.misses, PET.misses + PET2.misses)
  assert.equal(pets.hitPct, ((PET.hits + PET2.hits) / (PET.hits + PET2.hits + PET.misses + PET2.misses)) * 100)
  assert.equal(pets.pct, 100)
  assert.equal(sum(rows.map((r) => r.total)), sum([PET, PET2, YOU, KYLE].map((s) => s.total)))
})

test('your name is not known yet: the row reads "Your Pets"', () => {
  const rows = level1(panel([PET, PET2, YOU], LAYOUTS[1], null, { selfName: null }))
  assert.equal(rows.find((r) => r.id === OWN_PETS_ID)?.name, 'Your Pets')
})

test('three pets: one row, and its drill lists each pet, ranked, each drilling with the pack as its parent', () => {
  const list = [PET, PET2, PET3, YOU]
  const rows = level1(panel(list, LAYOUTS[1], null, ON))
  assert.deepEqual(rows.map((r) => r.name), ["Malkil's Pets", 'You'])
  const open = panel(list, LAYOUTS[1], OWN_PETS_ID, ON)
  assert.equal(open.level, 2)
  if (open.level !== 2) return
  assert.equal(open.subject.name, "Malkil's Pets")
  assert.equal(open.parent, null, 'Its own bar: the pack is a level-1 bar, so Back goes to the list')
  assert.deepEqual(open.pets, [])
  assert.deepEqual(open.members?.map((m) => m.name), ['Vebarn', 'Jaber', 'Gonekn'])
  assert.deepEqual(open.rows.map((r) => (r.kind === 'pet' ? r.pet.name : r.skill.name)), ['Vebarn', 'Jaber', 'Gonekn'])
  assert.equal(sum(open.rows.map((r) => r.total)), open.subject.total)
  // The headline over the drill is the pack's own figures, counted once.
  assert.deepEqual(panelTotals(open, 1, 1).total, PET.total + PET2.total + PET3.total)
  assert.equal(panelRate(open, 1), PET.dps + PET2.dps + PET3.dps)
  const pet = panel(list, LAYOUTS[1], PET2.id, ON)
  assert.equal(pet.level === 2 && pet.parent?.id, OWN_PETS_ID)
  assert.equal(pet.level === 2 && pet.rows.length, 1, "the pet's own abilities")
})

test('Inside your bar: your bar is unchanged; opened, it lists one "Malkil\'s Pets" line that opens to each pet', () => {
  const list = [PET, PET2, YOU, KYLE]
  assert.deepEqual(level1(panel(list, LAYOUTS[0], null, ON)), level1(panel(list, LAYOUTS[0], null, null)))
  const you = panel(list, LAYOUTS[0], 'you', ON)
  assert.equal(you.level, 2)
  if (you.level !== 2) return
  const petLines = you.rows.filter((r) => r.kind === 'pet')
  assert.deepEqual(petLines.map((r) => (r.kind === 'pet' ? r.pet.name : '')), ["Malkil's Pets"])
  assert.equal(panelTotals(you, 1, 1).total, YOU.total + PET.total + PET2.total)
  const pets = panel(list, LAYOUTS[0], OWN_PETS_ID, ON)
  assert.equal(pets.level === 2 && pets.parent?.id, 'you', 'Back from the pack goes to your bar')
  const one = panel(list, LAYOUTS[0], PET.id, ON)
  assert.equal(one.level === 2 && one.parent?.id, OWN_PETS_ID, 'Back from a pet goes to the pack')
})

test('Inside its owner\'s bar: a group mate\'s two pets ride inside his bar; opened, it lists one "Bob\'s Pets" line', () => {
  const list = [PET, YOU, BOB, ZOB, ZOB2]
  const rows = level1(panel(list, LAYOUTS[0], null, ON))
  assert.deepEqual(rows.map((r) => r.name), ['You', 'Bob'])
  assert.equal(rows[0].total, YOU.total + PET.total, 'your one pet stays inside your bar')
  assert.equal(rows[1].total, BOB.total + ZOB.total + ZOB2.total)
  const bob = panel(list, LAYOUTS[0], 'member:bob', ON)
  assert.equal(bob.level, 2)
  if (bob.level !== 2) return
  assert.deepEqual(bob.rows.filter((r) => r.kind === 'pet').map((r) => (r.kind === 'pet' ? r.pet.name : '')), ["Bob's Pets"])
  assert.equal(panelTotals(bob, 1, 1).total, BOB.total + ZOB.total + ZOB2.total)
  const pets = panel(list, LAYOUTS[0], allyPetsId('bob'), ON)
  assert.equal(pets.level === 2 && pets.parent?.id, 'member:bob', 'Back from the pack goes to his bar')
  const one = panel(list, LAYOUTS[0], ZOB.id, ON)
  assert.equal(one.level === 2 && one.parent?.id, allyPetsId('bob'), 'Back from a pet goes to the pack')
})

test('With its owner: the pair\'s second line is the pack, its box the pair\'s total', () => {
  const p = panel([PET, PET2, YOU, KYLE, BOB, ZOB, ZOB2], LAYOUTS[2], null, ON)
  assert.equal(p.level, 1)
  if (p.level !== 1 || !p.groups) return assert.fail('grouped rows')
  const mine = p.groups.find((g) => g.id === 'you')
  assert.deepEqual(mine?.lines.map((l) => l.label), ['You', "Malkil's Pets"])
  assert.equal(mine?.total, YOU.total + PET.total + PET2.total)
  const bobs = p.groups.find((g) => g.id === 'member:bob')
  assert.deepEqual(bobs?.lines.map((l) => l.label), ['Bob', "Bob's Pets"])
  assert.equal(bobs?.total, BOB.total + ZOB.total + ZOB2.total)
  assert.equal(p.groups.length, 3)
  // The second line drills into the pack.
  const open = panel([PET, PET2, YOU], LAYOUTS[2], OWN_PETS_ID, ON)
  assert.equal(open.level === 2 && open.members?.length, 2)
})

test('a group mate with no row of their own: the name comes from the pets\' rows, "(guessed)" dropped', () => {
  const rows = level1(panel([YOU, STRAY, STRAY2], LAYOUTS[1], null, ON))
  assert.deepEqual(rows.map((r) => r.name), ['You', "Nobody's Pets"])
  const bob = level1(panel([YOU, ZOB, ZOB2], LAYOUTS[1], null, ON))
  assert.deepEqual(bob.map((r) => r.name), ['You', "Bob's Pets"])
  // The grouped meter adds an idle owner line above the pack.
  const g = panel([YOU, STRAY, STRAY2], LAYOUTS[2], null, ON)
  assert.deepEqual(g.level === 1 && g.groups?.map((r) => r.lines.length), [1, 2])
  assert.equal(g.level === 1 && g.groups?.[1].lines[0].source.total, 0)
})

test('pets with no known owner are never packed, whatever their number', () => {
  for (const l of LAYOUTS) {
    const list = [YOU, LOST, LOST2]
    assert.deepEqual(panel(list, l, null, ON), panel(list, l, null, null), l.name)
  }
})

test('every source is in exactly one place and the totals are conserved, in every layout', () => {
  const list = [PET, PET2, PET3, YOU, BOB, ZOB, ZOB2, STRAY, STRAY2, LOST, LOST2]
  const all = sum(list.map((s) => s.total))
  for (const l of LAYOUTS) {
    const rows = level1(panel(list, l, null, ON))
    assert.equal(sum(rows.map((r) => r.total)), all, l.name)
    // Inside its owner's bar: yours and Bob's ride inside their owners' bars; Nobody has no bar.
    assert.equal(rows.filter((r) => isPetPackId(r.id)).length, l.combine ? 1 : 3, l.name)
  }
})

test('the paste of a pack\'s drill states its figures once and lists the pets', () => {
  const list = [PET, PET2, YOU]
  const seg = { name: 'a fire giant warrior', kind: 'fight', durationSec: 60, entities: list } as unknown as SegmentView
  const open = panel(list, LAYOUTS[1], OWN_PETS_ID, ON)
  if (open.level !== 2) return assert.fail('drilled')
  const text = formatDrillText(seg, open.subject, open.pets, { selfLabel: null, total: open.subject.total, dps: open.subject.dps, members: open.members })
  assert.match(text, /Malkil's Pets/)
  assert.match(text, /Vebarn \(pet\)/)
  assert.match(text, /Jaber \(pet\)/)
  assert.doesNotMatch(text, /No skill breakdown/)
  const top = panel(list, LAYOUTS[1], null, ON)
  if (top.level !== 1) return assert.fail('level 1')
  const shown = { rows: top.sources, total: open.subject.total + YOU.total, dps: 1, activeDps: 1 }
  const out = formatSegmentText({ ...seg, outTotal: 1, outDps: 1, activeDps: 1, activeSec: 60, enemyHealTotal: 0 } as SegmentView, 'out', null, shown)
  assert.match(out, /Malkil's Pets/)
  assert.doesNotMatch(out, /Malkil's Pets \(pet\)/)
})

// From Rulers of Kunark the engine keeps up to three summoned pets per player (engine
// combat/petcap.rs, 2026-12-02 best guess): its rows are `pet:<name>#<gen>`, kind `pet`, one per pet.
const ENGINE_PETS = [
  dealt('pet:kabantik#1', 'Kabantik', 'pet', 2400),
  dealt('pet:lonekn#1', 'Lonekn', 'pet', 1800),
  dealt('pet:vasarer#1', 'Vasarer', 'pet', 600)
]

test('the engine\'s two and three pets of yours, switch off: each layout shows each pet as it always did', () => {
  for (const n of [2, 3]) {
    const list = [...ENGINE_PETS.slice(0, n), YOU, KYLE]
    // Its own bar: one bar per pet.
    const own = level1(panel(list, LAYOUTS[1], null, null))
    assert.deepEqual(own.filter((r) => r.kind === 'pet').map((r) => r.name), ENGINE_PETS.slice(0, n).map((p) => p.name))
    // Inside your bar: every pet folded into yours, and back as one line each in your drill.
    const nested = level1(panel(list, LAYOUTS[0], null, null))
    assert.equal(nested.filter((r) => r.kind === 'pet').length, 0)
    assert.equal(nested.find((r) => r.id === 'you')?.total, YOU.total + sum(ENGINE_PETS.slice(0, n).map((p) => p.total)))
    const you = panel(list, LAYOUTS[0], 'you', null)
    assert.equal(you.level === 2 && you.rows.filter((r) => r.kind === 'pet').length, n)
    // With its owner: one line per pet under you.
    const g = panel(list, LAYOUTS[2], null, null)
    const mine = g.level === 1 ? g.groups?.find((r) => r.id === 'you') : undefined
    assert.deepEqual(mine?.lines.map((l) => l.label), ['You', ...ENGINE_PETS.slice(0, n).map((p) => p.name)])
  }
})

test('the engine\'s two and three pets of yours, switch on: one "Malkil\'s Pets" row in every layout', () => {
  for (const n of [2, 3]) {
    const list = [...ENGINE_PETS.slice(0, n), YOU, KYLE]
    const own = level1(panel(list, LAYOUTS[1], null, ON))
    assert.deepEqual(own.map((r) => r.name).sort(), ['Kyle', "Malkil's Pets", 'You'])
    assert.equal(own.find((r) => r.id === OWN_PETS_ID)?.total, sum(ENGINE_PETS.slice(0, n).map((p) => p.total)))
    const open = panel(list, LAYOUTS[1], OWN_PETS_ID, ON)
    assert.equal(open.level === 2 && open.members?.length, n)
    const you = panel(list, LAYOUTS[0], 'you', ON)
    assert.deepEqual(you.level === 2 && you.rows.filter((r) => r.kind === 'pet').map((r) => (r.kind === 'pet' ? r.pet.name : '')), ["Malkil's Pets"])
    const g = panel(list, LAYOUTS[2], null, ON)
    const mine = g.level === 1 ? g.groups?.find((r) => r.id === 'you') : undefined
    assert.deepEqual(mine?.lines.map((l) => l.label), ['You', "Malkil's Pets"])
  }
})

test('the gathered row carries no kind word (its name says pets); a single pet keeps its word', () => {
  assert.equal(kindSuffix({ kind: 'pet', id: OWN_PETS_ID }), '')
  assert.equal(kindSuffix({ kind: 'allyPet', id: allyPetsId('bob') }), '')
  assert.equal(kindSuffix({ kind: 'pet', id: 'pet:kabantik#1' }), ' ·pet')
  assert.equal(kindSuffix({ kind: 'allyPet', id: 'allypet:bob:zobaner' }), ' ·ally')
})
