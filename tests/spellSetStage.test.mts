// THE SAVED SET WORKBENCH'S STAGED CHANGES AND CLICKS (src/shared/spellSetStage.ts; fork #13).
// Owner, 2026-12-01: "there are just way to many steps to go through"; design B: click a gem, then a
// spell, and the pick moves to the next empty gem; every edit staged with Undo until Send; and on the
// Suggested pane the closest saved set's difference ("include the DIFF from option C").

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSet, renameSet, setGem, type SpellSetDraft } from '../src/shared/spellSetsEdit'
import type { SpellSetFile } from '../src/shared/spellSetsFile'
import {
  closestSets,
  compareChoices,
  overwriteChoices,
  duplicateSet,
  findSets,
  iconsByName,
  likenessTags,
  nextGemSlot,
  paletteFromReference,
  paletteWithMore,
  placeSpell,
  stageEdit,
  stageOf,
  stageRebase,
  stageUndo,
  stageUndoAll,
  stagedChanges,
  stagedStatus,
  swapGems,
  STAGE_UNDO_MAX
} from '../src/shared/spellSetStage'
import type { LineRef } from '../src/shared/spellLineRef'

const E = null
function fileOf(stamp: string, sets: { slot: number; name: string; gems: (number | null)[] }[]): SpellSetFile {
  return { file: 'Pat_oggok_LO1.ini', character: 'Pat', server: 'oggok', loadout: 1, mtimeMs: 0, stamp, sets }
}
const FILE = fileOf('s1', [
  { slot: 1, name: 'Buffs', gems: [10, 11, 12, 13] },
  { slot: 2, name: 'Combat', gems: [20, 21, E, 23] },
  { slot: 3, name: 'Copy', gems: [10, 11, 12, 13] }
])

test('nothing staged: the file\'s own sets, no change, no undo', () => {
  const st = stageOf(FILE)
  assert.deepEqual(st.sets.map((s) => s.name), ['Buffs', 'Combat', 'Copy'])
  assert.equal(st.sets[0].gems.length, 14, 'gems padded to the 14 a set stores')
  assert.deepEqual(stagedChanges(st), [])
  assert.equal(st.past.length, 0)
})

test('every edit is one Undo step; a run with one tag (typing a name) is one step; a no-op is none', () => {
  let st = stageOf(FILE)
  st = stageEdit(st, (s) => setGem(s, 'slot:1', 4, 99))
  assert.equal(st.past.length, 1)
  assert.equal(stageEdit(st, (s) => setGem(s, 'slot:1', 4, 99)), st, 'the same edit again changes nothing')
  for (const name of ['B', 'Bu', 'Buf']) st = stageEdit(st, (s) => renameSet(s, 'slot:1', name), 'rename:slot:1')
  assert.equal(st.past.length, 2, 'three keys typed are one step')
  assert.equal(stagedChanges(st).length, 1)
  st = stageUndo(st)
  assert.equal(st.sets[0].name, 'Buffs', 'undo takes back the whole name')
  assert.equal(st.sets[0].gems[4], 99)
  st = stageUndo(stageUndo(st))
  assert.deepEqual(stagedChanges(st), [], 'undo past the first step stays at the file')
})

test('Undo all drops every change and can itself be undone; the history is bounded', () => {
  let st = stageOf(FILE)
  st = stageEdit(st, (s) => addSet(s, 'New one', [5]))
  st = stageEdit(st, (s) => setGem(s, 'slot:2', 2, 22))
  const all = stageUndoAll(st)
  assert.deepEqual(stagedChanges(all), [])
  assert.equal(stageUndoAll(all), all, 'nothing to undo: no step')
  assert.equal(stagedChanges(stageUndo(all)).length, 2, 'Undo brings the changes back')
  let many = stageOf(FILE)
  for (let i = 0; i < STAGE_UNDO_MAX + 20; i++) many = stageEdit(many, (s) => setGem(s, 'slot:1', 5, 1000 + i))
  assert.equal(many.past.length, STAGE_UNDO_MAX)
})

test('a new read of the file: same bytes keep the stage; new bytes with nothing staged start over; with changes they stay and the send will refuse', () => {
  const st = stageEdit(stageOf(FILE), (s) => setGem(s, 'slot:1', 0, 7))
  assert.equal(stageRebase(st, FILE), st, 'the same stamp keeps everything')
  const saved = fileOf('s2', [{ slot: 1, name: 'Buffs', gems: [10] }])
  const clean = stageRebase(stageOf(FILE), saved)
  assert.equal(clean.base, saved, 'nothing staged: the new read is the base')
  const held = stageRebase(st, saved)
  assert.equal(held.base.stamp, 's1', 'changes staged: the base (and the stamp a send carries) stay the old read')
  assert.equal(held.newer, saved)
  assert.equal(held.sets[0].gems[0], 7)
  assert.equal(stageRebase(held, saved), held)
  const fresh = stageUndoAll(held)
  assert.equal(fresh.base, saved, 'Undo all after the change on disk loads the newer read')
  assert.equal(fresh.newer, undefined)
  assert.equal(stageRebase(held, FILE).newer, undefined, 'the file back to the old bytes clears the warning')
  assert.equal(stageRebase(st, { ...saved, file: 'Other_x_LO1.ini' }).base.file, 'Other_x_LO1.ini', 'another file starts its own stage')
})

test('each set is new, edited or as in the file', () => {
  let st = stageOf(FILE)
  st = stageEdit(st, (s) => addSet(s, 'Fresh'))
  st = stageEdit(st, (s) => setGem(s, 'slot:2', 2, 22))
  st = stageEdit(st, (s) => renameSet(s, 'slot:3', 'Copy '))
  assert.deepEqual(stagedStatus(st), { 'new:1': 'new', 'slot:2': 'edited' }, 'a trailing space is not a rename (the send trims)')
})

test('click a gem, then a spell: it lands and the pick moves to the next empty gem', () => {
  const sets = stageOf(FILE).sets
  const a = placeSpell(sets, 'slot:2', 0, 77)
  assert.equal(a.sets[1].gems[0], 77)
  assert.equal(a.next, 2, 'gem 3 (index 2) is the next empty one')
  const b = placeSpell(a.sets, 'slot:2', 2, 78)
  assert.equal(b.next, 4, 'then the first empty after it')
  const full: SpellSetDraft[] = [{ key: 'k', name: 'Full', gems: Array.from({ length: 14 }, (_, i) => 100 + i) }]
  assert.equal(placeSpell(full, 'k', 5, 999).next, 6, 'no empty gem: the next one')
  assert.equal(placeSpell(full, 'k', 13, 999).next, 13, 'the last gem stays')
  assert.equal(nextGemSlot([1, E, 3, 4], 2), 1, 'no empty gem after it: the first empty one before it')
})

test('a spell the set already holds moves to the clicked gem (a set holds a spell once)', () => {
  const sets = stageOf(FILE).sets
  const { sets: out } = placeSpell(sets, 'slot:1', 6, 11)
  assert.deepEqual(out[0].gems.slice(0, 7), [10, E, 12, 13, E, E, 11])
  assert.equal(out[1], sets[1], 'other sets untouched')
  assert.deepEqual(placeSpell(sets, 'nope', 0, 1).sets, sets)
})

test('drag a gem onto another: they trade places', () => {
  const sets = stageOf(FILE).sets
  const out = swapGems(sets, 'slot:2', 0, 2)
  assert.deepEqual(out[1].gems.slice(0, 4), [E, 21, 20, 23])
  assert.equal(swapGems(sets, 'slot:2', 1, 1)[1], sets[1])
  assert.equal(swapGems(sets, 'slot:2', 1, 20)[1], sets[1], 'out of range: no change')
})

test('Duplicate names the copy "<name> 2"; find narrows by name; look-alike tags name the closest', () => {
  const sets = stageOf(FILE).sets
  const dup = duplicateSet(sets, 'slot:1')
  assert.equal(dup.at(-1)?.name, 'Buffs 2')
  assert.deepEqual(dup.at(-1)?.gems, sets[0].gems)
  assert.deepEqual(findSets(sets, ' com ').map((s) => s.name), ['Combat'])
  assert.equal(findSets(sets, '').length, 3)
  const tags = likenessTags(sets)
  assert.deepEqual(tags['slot:1'], { tag: 'same', other: 'Copy', apart: 0 })
  assert.deepEqual(tags['slot:3'], { tag: 'same', other: 'Buffs', apart: 0 })
  assert.equal(tags['slot:2'], undefined)
  const near = setGem(sets, 'slot:3', 0, 50)
  assert.equal(likenessTags(near)['slot:1']?.tag, '≈1')
})

test('the closest saved set to a suggestion: fewest spells apart first, what would go and come in', () => {
  const sets = [
    { key: 'a', name: 'Old buffs', spells: ['Strength', 'Stamina', 'Resist Cold', 'Resist Fire'] },
    { key: 'b', name: 'Buffs', spells: ['Strength', 'Stamina', 'Agility', "Talisman of Altuna"] },
    { key: 'c', name: 'Empty', spells: [] }
  ]
  const ranked = closestSets(sets, ['Strength', 'Stamina', 'Agility', 'Talisman of Altuna II', 'Guardian'])
  assert.deepEqual(ranked.map((r) => r.key), ['b', 'a', 'c'])
  assert.deepEqual(ranked[0], { key: 'b', name: 'Buffs', same: 4, older: 0, out: [], in: ['Guardian'], apart: 1 }, 'a rank word is the same spell')
  assert.deepEqual(ranked[1].out, ['Resist Cold', 'Resist Fire'])
  assert.deepEqual(ranked[1].in, ['Agility', 'Talisman of Altuna II', 'Guardian'])
  assert.equal(ranked[1].apart, 3)
  assert.equal(ranked[2].apart, 5)
  const tie = closestSets([{ key: 'z', name: 'Zed', spells: ['A'] }, { key: 'y', name: 'Abe', spells: ['A'] }], ['A', 'B'])
  assert.deepEqual(tie.map((r) => r.name), ['Abe', 'Zed'], 'a tie goes by name')
  // An older rung of a suggested spell is an upgrade: neither going nor coming in, so that set is closer.
  const heals = [
    { key: 'g', name: 'Gamma Heals', spells: ['Minor Healing', 'Light Healing', 'Healing'] },
    { key: 'a', name: 'Alpha Buffs', spells: ['Courage', 'Center', 'Daring'] }
  ]
  const newer = new Map([['healing', 'Greater Healing'], ['light healing', 'Greater Healing']])
  const r = closestSets(heals, ['Greater Healing', 'Celestial Healing', 'Word of Healing'], newer)
  assert.equal(r[0].key, 'g', 'Gamma Heals ranks first on its older rung')
  assert.equal(r[0].older, 1, 'one older rung counted against one newer spell (the second stays a spell that would go)')
  assert.deepEqual(r[0].out, ['Minor Healing', 'Healing'], 'the first older rung in gem order takes the upgrade')
  assert.deepEqual(r[0].in, ['Celestial Healing', 'Word of Healing'])
  assert.equal(r[1].apart, 3)
})

test('All spells in the palette: the reference list by job, narrowed by name, the spell file\'s rows after it once each', () => {
  const ref = {
    count: 3,
    casters: 1,
    groups: [
      { role: 'buff', label: 'Buffs', picks: [{ name: 'Stamina', iconId: 4 }, { name: 'Strength' }] },
      { role: 'heal', label: 'Heals', picks: [{ name: 'Greater Healing', iconId: 9 }] }
    ]
  } as unknown as LineRef
  assert.deepEqual(paletteFromReference(ref, ''), [{ name: 'Stamina', iconId: 4 }, { name: 'Strength' }, { name: 'Greater Healing', iconId: 9 }])
  assert.deepEqual(paletteFromReference(ref, 'st'), [{ name: 'Stamina', iconId: 4 }, { name: 'Strength' }])
  const listed = paletteFromReference(ref, 'heal')
  assert.deepEqual(paletteWithMore(listed, [{ name: 'Greater Healing' }, { name: 'Healing' }, { name: 'Healing' }]).map((p) => p.name), ['Greater Healing', 'Healing'])
  const icons = iconsByName([{ name: 'Frost Shock', iconId: 3 }, { name: 'Frost Shock II', iconId: 8 }, { name: 'Nope' }])
  assert.equal(icons.get('frost shock'), 3, 'a rank word folds onto the first icon')
  assert.equal(icons.size, 1)
})

test("the Suggested pane's compare: the file saved into, closest first and overwritable, then the other files' sets once", () => {
  const staged = [
    { key: 'slot:1', name: 'Old', spells: ['A', 'X', 'Y'] },
    { key: 'new:1', name: 'CL:Heal', spells: ['A', 'B'] }
  ]
  const others = [
    { key: 'Pat_oggok_LO1.ini|1', label: 'Old', name: 'Old', spells: ['A', 'X', 'Y'] },
    { key: 'Kim_oggok_LO2.ini|4', label: 'Kim (loadout 2): Heals', name: 'Heals', spells: ['B'] }
  ]
  const choices = compareChoices('Pat_oggok_LO1.ini', staged, others, { suggested: ['A', 'B'] })
  assert.deepEqual(
    choices.map((c) => [c.key, c.label, c.name, c.draftKey ?? '-']),
    [
      ['Pat_oggok_LO1.ini|new:1', 'CL:Heal · 2 of 2 same', 'CL:Heal', 'new:1'],
      ['Pat_oggok_LO1.ini|slot:1', 'Old · 1 of 2 same', 'Old', 'slot:1'],
      ['Kim_oggok_LO2.ini|4', 'Kim (loadout 2): Heals', 'Heals', '-']
    ],
    "the file's own sets come from the staged copy (with its new set), not the file as read"
  )
  assert.deepEqual(choices[1].spells, ['A', 'X', 'Y'])
  assert.deepEqual(overwriteChoices(choices).map((c) => c.draftKey), ['new:1', 'slot:1'], 'only the file saved into can be overwritten')
})

test('closestSets folds a numbered spell by its spell-aware key: Cannibalize II vs IV is one apart', () => {
  const r = closestSets([{ key: 'a', name: 'x', spells: ['Cannibalize II'] }], ['Cannibalize IV'])
  assert.equal(r[0].apart, 1)
})
