// PET GROUPS — the damage meter's "With its owner" layout (Malkil, 2026-10-21;
// docs/community/plans/DONE/2026-10-20-meter-pet-split.md), pinned on the synthetic meter fixture.
//
// What is worth pinning:
//   * CONSERVATION: grouping moves no damage. Every source appears on exactly one line, and the
//     rows' totals sum to the sources' totals.
//   * PAIRING: your pet joins your row; a group-mate's pet joins its charmer's row by the key in its
//     id; a pet with no master row stays a row of its own with its full name.
//   * RANK BY DPS (owner, 2026-12-08: "it should not be total damage, it should be by DPS"): rows by
//     their combined rate, the total breaking a tie; a row's pets the same way.
//   * HONEST LENGTHS: every line's width is its OWN rate against the top row's, and the shared bar
//     is the row's rate against the top row's. A tiny pair is a tiny bar, whatever its text needs.
//   * NAMES: a paired ally pet drops the `Pet (…) - Owner` wrapper; only that exact shape does.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cat, skill, source, PET, YOU } from './combatMeterFixture.mts'
import { pairedPetLabel, petGroupRows, summedFigures } from '../src/shared/combatPetGroups'
import { assignPets, editablePet, readAssignments, saveAssignment } from '../src/shared/petAssignments'
import { groupedPanel, meterPanel } from '../src/renderer/src/features/combat/petRows'
import type { SourceView } from '../src/shared/combat'

function dealt(id: string, name: string, kind: SourceView['kind'], total: number): SourceView {
  return source(id, name, kind, [cat('melee', [skill('Melee', { total, hits: 10, max: total })])])
}

const BOB = dealt('member:bob', 'Bob', 'member', 4000)
const ZOB = dealt('allypet:bob:zobaner', 'Pet (Zobaner) - Bob', 'allyPet', 2000)
const KYLE = dealt('member:kyle', 'Kyle', 'member', 5000)
const GNOMER = dealt('member:gnomer', 'Gnomer', 'other', 60)
const KIB = dealt('allypet:gnomer:kibbit', 'Pet (Kibbit) - Gnomer', 'allyPet', 30)
const STRAY = dealt('allypet:nobody:wolf', 'Pet (a wolf) - Nobody', 'allyPet', 500)

const ALL = [PET, YOU, KYLE, BOB, ZOB, STRAY, GNOMER, KIB]

test('pet corrections are reversible, stay in one visit and cannot replace a direct claim', () => {
  const pet = dealt('member:jeber', 'Pet (Jeber) - owner unknown', 'other', 100)
  const inferred = dealt('allypet:kyle:jeber', 'Pet (Jeber) - Kyle (pet spell)', 'allyPet', 100)
  const change = { visit: '1', pet: 'Jeber', owner: 'Bob' }
  const saved = readAssignments(saveAssignment([], change))
  assert.equal(editablePet(ZOB), null)
  assert.deepEqual(readAssignments('[null, {}, 1]'), [])
  for (const original of [pet, inferred]) {
    const rows = [BOB, ZOB, original]
    const corrected = assignPets(rows, saved, '1')
    const [group] = petGroupRows(corrected)
    assert.equal(group.total, 6100)
    assert.equal(group.lines[2].label, 'Jeber (manual)')
    assert.equal(group.lines[2].source.skills, original.skills)
    assert.equal(assignPets(rows, saved, '2'), rows)
    assert.equal(assignPets(rows, readAssignments(saveAssignment(saved, { ...change, owner: '' })), '1'), rows)
  }
})

test('two pets share an idle owner in the grouped meter without adding any damage', () => {
  const pet = dealt('allypet:bob:jeber', 'Pet (Jeber) - Bob (pet spell)', 'allyPet', 100)
  const panel = groupedPanel(meterPanel([ZOB, pet], false, null), true)
  assert.ok(panel.level === 1 && panel.groups?.length === 1)
  assert.deepEqual(panel.groups[0].lines.map((l) => l.label), ['Bob', 'Zobaner', 'Jeber (pet spell)'])
  assert.equal(panel.groups[0].total, 2100)
  assert.equal(panel.sources.length, 2)
})

test('combined pet rows keep both active DPS and swings against invulnerable targets', () => {
  const owner = { ...YOU, activeDps: 80, missBreakdown: { ...YOU.missBreakdown, invulnerable: 2 } }
  const pet = { ...PET, activeDps: 15, missBreakdown: { ...PET.missBreakdown, invulnerable: 3 } }
  const combined = summedFigures([owner, pet])
  assert.equal(combined.activeDps, 95)
  assert.equal(combined.missBreakdown.invulnerable, 5)
  assert.equal(combined.total, YOU.total + PET.total)
})

test('grouping moves no damage: every source on one line, totals conserved', () => {
  const rows = petGroupRows(ALL)
  const ids = rows.flatMap((r) => r.lines.map((l) => l.source.id))
  assert.deepEqual([...ids].sort(), ALL.map((s) => s.id).sort())
  const sum = (xs: number[]): number => xs.reduce((n, x) => n + x, 0)
  assert.equal(sum(rows.map((r) => r.total)), sum(ALL.map((s) => s.total)))
  for (const r of rows) assert.equal(r.total, sum(r.lines.map((l) => l.source.total)))
})

test('your pet joins your row, a group-mate pet joins its charmer, the master is the first line', () => {
  const rows = petGroupRows(ALL)
  const mine = rows.find((r) => r.id === YOU.id)
  assert.deepEqual(mine?.lines.map((l) => l.source.id), [YOU.id, PET.id])
  const bobs = rows.find((r) => r.id === BOB.id)
  assert.deepEqual(bobs?.lines.map((l) => l.source.id), [BOB.id, ZOB.id])
  // an `other` row (the roster never learned Gnomer) is still a master by its id
  assert.deepEqual(rows.find((r) => r.id === GNOMER.id)?.lines.map((l) => l.label), ['Gnomer', 'Kibbit'])
})

test('a pet with no master row stays a row of one, with its full name', () => {
  const rows = petGroupRows(ALL)
  const stray = rows.find((r) => r.id === STRAY.id)
  assert.equal(stray?.lines.length, 1)
  assert.equal(stray?.lines[0].label, 'Pet (a wolf) - Nobody')
  // your pet with no You row in the list (scoped out, or you dealt nothing) is the same
  const alone = petGroupRows([PET, KYLE])
  assert.deepEqual(alone.map((r) => r.lines.length), [1, 1])
})

test('rows rank by combined dps and every width is a rate against the top row', () => {
  const rows = petGroupRows(ALL)
  const rates = rows.map((r) => r.dps)
  assert.deepEqual(rates, [...rates].sort((a, b) => b - a))
  const top = rows[0].dps
  assert.equal(rows[0].pct, 100)
  for (const r of rows) {
    assert.equal(r.pct, (r.dps / top) * 100)
    for (const l of r.lines) assert.equal(l.pct, (l.source.dps / top) * 100)
  }
  // the tiny pair stays tiny: 90 of 16,000 is well under a percent, its lines smaller still
  const tiny = rows.find((r) => r.id === GNOMER.id)
  assert.ok(tiny && tiny.pct < 1 && tiny.lines.every((l) => l.pct < tiny.pct))
})

test('a row dps is the sum of its sources, each over its own attacking time', () => {
  const mine = petGroupRows(ALL).find((r) => r.id === YOU.id)
  assert.equal(mine?.dps, YOU.dps + PET.dps)
})

/** A source with its own rate, as the engine states it (over the source's own clock). */
function rated(base: SourceView, dps: number): SourceView {
  return { ...base, dps }
}

test("the owner's fight: the pair with the higher dps ranks first though its total is lower", () => {
  // 2026-12-08: "You + Jaber" 1.0k dps over 58.8k sat above "Malkil + Xarann" 2.0k dps over 54.2k.
  const you = rated(dealt('you', 'You', 'you', 40000), 600)
  const jaber = rated(dealt('pet:9', 'Jaber', 'pet', 18800), 400)
  const malkil = rated(dealt('member:malkil', 'Malkil', 'member', 30000), 1200)
  const xarann = rated(dealt('allypet:malkil:xarann', 'Pet (Xarann) - Malkil', 'allyPet', 24200), 800)
  const rows = petGroupRows([you, jaber, malkil, xarann])
  assert.deepEqual(rows.map((r) => r.id), [malkil.id, you.id])
  assert.deepEqual(rows.map((r) => [r.total, r.dps]), [[54200, 2000], [58800, 1000]])
  // the longest bar is the top row; the other is its rate against it, not its total
  assert.deepEqual(rows.map((r) => r.pct), [100, 50])
})

test('a dps tie goes to the bigger total', () => {
  const a = rated(dealt('member:a', 'Ann', 'member', 1000), 500)
  const b = rated(dealt('member:b', 'Bea', 'member', 3000), 500)
  assert.deepEqual(petGroupRows([a, b]).map((r) => r.id), [b.id, a.id])
})

test("a row's pets rank by their own dps, not their totals", () => {
  const boss = rated(dealt('member:bob', 'Bob', 'member', 1000), 100)
  const slow = rated(dealt('allypet:bob:old', 'Pet (Old) - Bob', 'allyPet', 5000), 50)
  const fast = rated(dealt('allypet:bob:new', 'Pet (New) - Bob', 'allyPet', 2000), 200)
  const [row] = petGroupRows([boss, slow, fast])
  assert.deepEqual(row.lines.map((l) => l.label), ['Bob', 'New', 'Old'])
  assert.equal(row.dps, 350)
  assert.deepEqual(row.lines.map((l) => l.pct), [(100 / 350) * 100, (200 / 350) * 100, (50 / 350) * 100])
})

test('only the exact `Pet (<pet>) - <Owner>` wrapper is unwrapped, owner case-insensitively', () => {
  assert.equal(pairedPetLabel(ZOB, BOB), 'Zobaner')
  assert.equal(pairedPetLabel(dealt('allypet:bob:x', 'Pet (a fire giant warrior) - bob', 'allyPet', 1), BOB), 'a fire giant warrior')
  assert.equal(pairedPetLabel(dealt('allypet:bob:x', 'Pet (Zobaner) - Robert', 'allyPet', 1), BOB), 'Pet (Zobaner) - Robert')
  assert.equal(pairedPetLabel(PET, YOU), 'Vebarn')
})

test('groupedPanel regroups level 1 only, and leaves the panel alone when off', () => {
  const panel = meterPanel(ALL, false, null)
  assert.equal(groupedPanel(panel, false), panel)
  const on = groupedPanel(panel, true)
  assert.ok(on.level === 1 && on.groups && on.groups.length === 5)
  // a drill is the separate layout's drill: the grouped flag never touches level 2
  const drilled = meterPanel(ALL, false, { entityId: PET.id })
  assert.equal(groupedPanel(drilled, true), drilled)
  assert.ok(drilled.level === 2 && drilled.parent === null)
})

test('the separate list and a drill rank by dps too: lanes by their rate, a pet line by its own', () => {
  const you = rated(dealt('you', 'You', 'you', 40000), 600)
  const malkil = rated(dealt('member:malkil', 'Malkil', 'member', 30000), 1200)
  const level1 = meterPanel([you, malkil], false, null)
  assert.ok(level1.level === 1)
  assert.deepEqual(level1.sources.map((s) => [s.id, s.pct]), [[malkil.id, 100], [you.id, 50]])
  // your drill over 100 active seconds: your Melee lane is 400 dps, Jaber 500 over his own clock
  const jaber = rated(dealt('pet:9', 'Jaber', 'pet', 18800), 500)
  const drilled = meterPanel([you, jaber], true, { entityId: you.id }, { activeSec: 100 })
  assert.ok(drilled.level === 2)
  assert.deepEqual(drilled.rows.map((r) => [r.kind, r.dps, r.pct]), [['pet', 500, 100], ['skill', 400, 80]])
})
