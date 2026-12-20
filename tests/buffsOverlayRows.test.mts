// The Buffs tab's diagnostics table hides nothing without a way back (owner, 2026-12-15): "Hide unknown" (on by
// default) says "N hidden: unknown · Show", and the 200-row cap says "N hidden: past the first 200 · Show".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { OverlayMessage, OverlayVerdict } from '../src/shared/types'
import { OVERLAY_ROW_CAP, overlayRows } from '../src/renderer/src/features/buffs/overlayRows'

const msg = (i: number, verdict: OverlayVerdict): OverlayMessage => ({ text: `message ${String(i)}`, role: 'landing', verdict, spells: [], total: 1 })

test('Hide unknown counts exactly the unknown rows, and switching it off brings them back in order', () => {
  const sorted = [msg(1, 'verified'), msg(2, 'unknown'), msg(3, 'shared'), msg(4, 'unknown'), msg(5, 'contradicts-wiki')]
  const on = overlayRows(sorted, { hideUnknown: true, capped: true })
  assert.deepEqual(on.rows.map((m) => m.text), ['message 1', 'message 3', 'message 5'])
  assert.equal(on.unknown, 2)
  assert.equal(on.more, 0)
  const off = overlayRows(sorted, { hideUnknown: false, capped: true })
  assert.equal(off.unknown, 0)
  assert.deepEqual(off.rows, sorted, 'every row, in the table order')
  assert.equal(off.rows.length - on.rows.length, on.unknown)
})

test('the cap lists the first 200 and counts the rest; Show lifts it', () => {
  const sorted = Array.from({ length: OVERLAY_ROW_CAP + 37 }, (_, i) => msg(i, i % 10 === 0 ? 'unknown' : 'verified'))
  const capped = overlayRows(sorted, { hideUnknown: true, capped: true })
  const unknown = sorted.filter((m) => m.verdict === 'unknown').length
  assert.equal(capped.unknown, unknown)
  assert.equal(capped.rows.length, OVERLAY_ROW_CAP)
  assert.equal(capped.more, sorted.length - unknown - OVERLAY_ROW_CAP)
  const all = overlayRows(sorted, { hideUnknown: true, capped: false })
  assert.equal(all.more, 0)
  assert.equal(all.rows.length, sorted.length - unknown)
  assert.equal(overlayRows(sorted, { hideUnknown: false, capped: false }).rows.length, sorted.length)
})
