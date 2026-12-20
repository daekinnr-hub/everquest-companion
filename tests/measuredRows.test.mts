// The rows in view of a table whose rows differ in height (lib/rowOffsets.ts, lib/useMeasuredRows.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rowOffsets, rowRange } from '../src/renderer/src/lib/rowOffsets'
import { withMeasured } from '../src/renderer/src/lib/useMeasuredRows'

test('the rows any part of which is in the range, and the pads make up the rest', () => {
  const at = rowOffsets([33, 53, 115, 53])
  assert.deepEqual(rowRange(at, 0, 33), { start: 0, end: 1 })
  assert.deepEqual(rowRange(at, 40, 90), { start: 1, end: 3 })
  assert.deepEqual(rowRange(at, 250, 9000), { start: 3, end: 4 })
  assert.deepEqual(rowRange(rowOffsets([]), 0, 800), { start: 0, end: 0 })
  for (let y = 0; y < 254; y += 7) {
    const { start, end } = rowRange(at, y, y + 100)
    assert.ok(at[start] <= y && (at[end] >= Math.min(254, y + 100)), String(y))
  }
})

test('a measured height replaces the guess; the same heights keep the map, so nothing draws again', () => {
  const first = withMeasured(new Map(), [['a', 53.03], ['b', 73.05]])
  assert.deepEqual([...first], [['a', 53.03], ['b', 73.05]])
  assert.equal(withMeasured(first, [['a', 53.2], ['b', 73.05]]), first)
  assert.deepEqual([...withMeasured(first, [['b', 33]])], [['a', 53.03], ['b', 33]])
})

test('a resize the observer reports after a scroll measures the rows drawn now, under their own keys', async () => {
  const { mountHook } = await import('./hookHost.mts')
  const { useMeasuredRows } = await import('../src/renderer/src/lib/useMeasuredRows')
  // The observer the hook puts on the body, kept as it was made: a delivery can land before the effect
  // that would replace it runs (a resize in the frame a scroll redrew the rows).
  const watching = new Map<unknown, () => void>()
  const g = globalThis as unknown as { ResizeObserver: unknown }
  const had = g.ResizeObserver
  g.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe(target: unknown): void { watching.set(target, this.cb) }
    disconnect(): void { /* a delivery already queued still lands */ }
  }
  try {
    const keys = Array.from({ length: 300 }, (_, i) => `r${String(i)}`)
    const tall = (k: string): number => 20 + (Number(k.slice(1)) % 7) * 10
    let onScroll = (): void => undefined
    const scroller = { scrollTop: 0, clientHeight: 200, addEventListener: (_: string, f: () => void) => { onScroll = f }, removeEventListener: () => undefined, getBoundingClientRect: () => ({ top: 0 }) }
    let drawn: string[] = []
    const body = { get children() { return drawn.map((k) => ({ getBoundingClientRect: () => ({ height: tall(k) }) })) } }
    const scrollRef = { current: scroller as unknown as HTMLElement }
    const bodyRef = { current: body as unknown as HTMLElement }
    const keyOf = (k: string): string => k
    const guess = (): number => 24
    const host = mountHook(() => {
      const win = useMeasuredRows({ rows: keys, keyOf, guess, scrollRef, bodyRef })
      drawn = keys.slice(win.start, win.end)
      return win
    })
    host.render()
    const first = watching.get(body)
    assert.ok(first, 'the body is observed')
    host.act(() => { scroller.scrollTop = 4000; onScroll() })
    host.render()
    const before = { ...host.value }
    assert.ok(before.start > 0, 'the scroll drew other rows')
    host.act(() => first())
    assert.deepEqual(host.value, before, 'the rows drawn now were already measured: nothing moves')
  } finally {
    g.ResizeObserver = had
  }
})
