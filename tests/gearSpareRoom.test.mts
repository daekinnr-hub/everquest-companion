// The Gear table's spare room goes to a cut side column before the Item name (review 2026-12-16: Slot read
// "SECON…" at 1280 and 1600 px while the Item column took every spare pixel). gear/gearFit.ts `spreadSpareRoom`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
// Resolve the renderer's Vite alias for this import.
const aliases = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('@shared/') ? new URL(`../src/shared/${specifier.slice(8)}`, import.meta.url).href : specifier, context)
} })
const { gearWholeColumns, spreadSpareRoom } = await import('../src/renderer/src/features/gear/gearFit')
aliases.deregister()

const FIT = { name: 200, wish: 74, slot: 74, zone: 122, mob: 146, AC: 50 }
const WHOLE = { slot: 101, zone: 150, mob: 158 }
const sum = (w: Readonly<Record<string, number>>): number => Object.values(w).reduce((a, n) => a + n, 0)

test('spare room widens Slot first, then Zone and Mob, never past their whole fit or the pane', () => {
  const pane = sum(FIT) + 8 + 40
  const out = spreadSpareRoom(FIT, WHOLE, pane)
  assert.equal(out.slot, 101, 'Slot holds SECONDARY whole')
  assert.equal(out.zone, 122 + 13, 'Zone takes what is left')
  assert.equal(out.mob, 146, 'nothing left for Mob')
  assert.equal(out.name, 200, 'the Item name keeps its own fit (and takes the rest as the flex column)')
  assert.ok(sum(out) <= pane - 8, 'the table never gets wider than the pane: nothing scrolls that did not')
  const roomy = spreadSpareRoom(FIT, WHOLE, 4000)
  assert.deepEqual([roomy.slot, roomy.zone, roomy.mob], [101, 150, 158], 'with room to spare each stops at its whole fit')
})

test('no spare room, or no measure yet: the typical fit, unchanged', () => {
  assert.equal(spreadSpareRoom(FIT, WHOLE, sum(FIT)), FIT)
  assert.equal(spreadSpareRoom(FIT, WHOLE, 0), FIT, 'the pane not measured yet')
})

test('the whole fit is asked only of the drawn side columns, at the table\'s cover, and the Slot column\'s one widest slot', () => {
  const cols = gearWholeColumns(['name', 'slot', 'zone', 'AC'] as never, null, {} as never)
  assert.deepEqual(cols.map((c) => c.id), ['slot', 'zone', 'slotWord'])
  assert.ok(cols.slice(0, 2).every((c) => c.cover === undefined), 'the typical 0.7 dropped: the table\'s 0.95 applies')
  const word = cols[2]!
  assert.equal(word.cell?.({ slots: ['PRIMARY', 'SECONDARY'] } as never), 'SECONDARY', 'a list is measured by its longest slot')
  assert.deepEqual(gearWholeColumns(['name', 'zone'] as never, null, {} as never).map((c) => c.id), ['zone'], 'no Slot column drawn: no slot word')
})

test('at 1280 px, with no spare room, Slot holds SECONDARY whole by taking from the Item name, never under 160 px', () => {
  const pane = sum(FIT) + 8
  const out = spreadSpareRoom(FIT, { ...WHOLE, slotWord: 101 }, pane)
  assert.equal(out.slot, 101)
  assert.equal(out.name, 200 - 27, 'the name gave the 27 px')
  assert.equal(sum(out), sum(FIT), 'the table is no wider: nothing scrolls')
  const tight = spreadSpareRoom({ ...FIT, name: 170 }, { ...WHOLE, slotWord: 101 }, sum({ ...FIT, name: 170 }) + 8)
  assert.deepEqual([tight.slot, tight.name], [84, 160], 'the name stops at 160; Slot takes what that leaves')
})
