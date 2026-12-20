// The client spell file's column layout (fix-spells-us-column-shift): the 2026-10-13 game patch
// inserted one column in 52..75, moving the effect slots 172 -> 173. Read from the file, both ways.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { INSERTED_COLUMN, spellsUsShift, spellsUsShifted, unshiftRow } from '../src/main/resist/spellsUsLayout'
import { parseSpellsUs } from '../src/main/resist/spellsUsParse'

const SLOTS = '1|0|-30|0|103|125'

/** A hand-made row (no slice of Daybreak's file enters this repo): a fire nuke, wizard level 1. */
function row(len: number, slotsAt: number, shiftFrom = 999): string {
  const f = Array.from({ length: len }, () => '0')
  for (let i = 36; i < 52; i++) f[i] = '255'
  f[0] = '6'
  f[1] = 'Test Bolt'
  f[29] = '2'
  f[47] = '1'
  f[slotsAt] = SLOTS
  // A patched row: the resist adjustment one column later.
  f[shiftFrom === 999 ? 78 : 79] = '-100'
  return f.join('^')
}

test('an unpatched file is read as before', () => {
  const text = [row(173, 172), row(173, 172)].join('\n')
  assert.equal(spellsUsShifted(text), false)
  const t = parseSpellsUs(text)['test bolt']
  assert.equal(t?.resistAdj, -100)
  assert.ok(t?.hpSlot, 'the damage slot is read')
})

test('a patched file is detected and read with the extra column dropped', () => {
  const text = [row(174, 173, 52), row(174, 173, 52)].join('\n')
  assert.equal(spellsUsShifted(text), true)
  const t = parseSpellsUs(text)['test bolt']
  assert.equal(t?.resistAdj, -100, 'the resist adjustment is back at 78')
  assert.ok(t?.hpSlot, 'the damage slot is back at 172')
})

test('unshift drops exactly one column, at the inserted index, and only from a patched row', () => {
  const f = Array.from({ length: 174 }, (_, i) => String(i))
  assert.equal(unshiftRow([...f], false).length, 174)
  const g = unshiftRow([...f], true)
  assert.equal(g.length, 173)
  assert.equal(g[INSERTED_COLUMN], String(INSERTED_COLUMN + 1))
  assert.equal(g[INSERTED_COLUMN - 1], String(INSERTED_COLUMN - 1))
})

// The 2026-11-16 game patch: sixteen more columns after aemaxtargets, the effect slots at 189 of 190.
test('the sixteen-column patch is detected and every read field is back in place', () => {
  const patched = (): string => {
    const f = Array.from({ length: 190 }, () => '0')
    for (let i = 36; i < 52; i++) f[i] = '255'
    f[0] = '6'
    f[1] = 'Test Bolt'
    f[29] = '2'
    f[47] = '1'
    f[76] = '165'
    f[79] = '-100'
    f[144] = '4'
    f[189] = SLOTS
    return f.join('^')
  }
  const text = [patched(), patched()].join('\n')
  assert.equal(spellsUsShift(text), 17)
  assert.equal(spellsUsShifted(text), true)
  const t = parseSpellsUs(text)['test bolt']
  assert.equal(t?.icon, 165)
  assert.equal(t?.resistAdj, -100)
  assert.equal(t?.aeMaxTargets, 4)
  assert.ok(t?.hpSlot, 'the damage slot is back at 172')
  const g = unshiftRow(Array.from({ length: 190 }, (_, i) => String(i)), 17)
  assert.equal(g.length, 173)
  assert.equal(g[172], '189')
  assert.equal(g[143], '144')
})

// The 2026-12-01 game patch: one more column between aemaxtargets and the slots, 191 fields, the
// slots at 190. Placed mid-block here (raw 175); the block unshiftRow drops is read by no reader.
test('the 2026-12-01 layout (191 fields, slots at 190) is shift 18 and every read field is back', () => {
  const patched = (): string => {
    const f = Array.from({ length: 191 }, () => '0')
    for (let i = 36; i < 52; i++) f[i] = '255'
    f[0] = '6'
    f[1] = 'Test Bolt'
    f[29] = '2'
    f[47] = '1'
    f[76] = '165'
    f[79] = '-100'
    f[144] = '4'
    f[190] = SLOTS
    return f.join('^')
  }
  const text = [patched(), patched()].join('\n')
  assert.equal(spellsUsShift(text), 18)
  const t = parseSpellsUs(text)['test bolt']
  assert.equal(t?.icon, 165)
  assert.equal(t?.resistAdj, -100)
  assert.equal(t?.aeMaxTargets, 4)
  assert.ok(t?.hpSlot, 'the damage slot is back at 172')
  const g = unshiftRow(Array.from({ length: 191 }, (_, i) => String(i)), 18)
  assert.equal(g.length, 173)
  assert.equal(g[172], '190')
  assert.equal(g[143], '144')
  assert.equal(g[51], '51')
})

// The 2026-12-15 game patch (client snapshot 2026-12-14_1438): one more column right before the slots, 192 fields,
// the slots at 191 (measured: 73,870 of 74,033 rows equal the 2026-12-09 file with raw column 190 removed). Every
// column a reader takes stays put; the block between aemaxtargets and the slots is read by no reader.
test('the 2026-12-15 layout (192 fields, slots at 191) is shift 19 and every read field is back', () => {
  const patched = (): string => {
    const f = Array.from({ length: 192 }, () => '0')
    for (let i = 36; i < 52; i++) f[i] = '255'
    f[0] = '6'
    f[1] = 'Test Bolt'
    f[29] = '2'
    f[47] = '1'
    f[76] = '165'
    f[79] = '-100'
    f[144] = '4'
    f[190] = '1'
    f[191] = SLOTS
    return f.join('^')
  }
  const text = [patched(), patched()].join('\n')
  assert.equal(spellsUsShift(text), 19)
  const t = parseSpellsUs(text)['test bolt']
  assert.equal(t?.icon, 165)
  assert.equal(t?.resistAdj, -100)
  assert.equal(t?.aeMaxTargets, 4)
  assert.ok(t?.hpSlot, 'the damage slot is back at 172')
  const g = unshiftRow(Array.from({ length: 192 }, (_, i) => String(i)), 19)
  assert.equal(g.length, 173)
  assert.equal(g[172], '191')
  assert.equal(g[143], '144')
  assert.equal(g[51], '51')
})

test('the shift is a count: none, one column, seventeen', () => {
  assert.equal(spellsUsShift([row(173, 172), row(173, 172)].join('\n')), 0)
  assert.equal(spellsUsShift([row(174, 173, 52), row(174, 173, 52)].join('\n')), 1)
  assert.equal(spellsUsShift('1^Short^row'), 0)
})
