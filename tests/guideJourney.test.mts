import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currentTrioKey, guideJourney, guideShowsOwnLog } from '../src/shared/guideJourney.ts'
import type { ClassAbbr, ComboInterval, ComboSnap } from '../src/shared/classCombo.ts'

const A: ClassAbbr[] = ['WAR', 'CLR', 'WIZ']
const B: ClassAbbr[] = ['ENC', 'MNK', 'DRU']
function interval(start: number, classes = A, patch: Partial<ComboInterval> = {}): ComboInterval {
  return {
    id: `at-${String(start)}`, startTs: start, startLo: start, startHi: start,
    endTs: null, endLo: null, endHi: null, startReason: 'who', expectedSlots: 3,
    slots: classes.map((abbr) => ({ candidates: [abbr], confidence: 1, provenance: 'who', because: [] })),
    levelLo: null, levelHi: null, evidenceCount: 1, userLocked: false, ...patch
  }
}
function snap(...intervals: ComboInterval[]): ComboSnap {
  return { intervals, current: intervals.at(-1) ?? null, ready: true }
}
const ding = (ts: number, level: number): { ts: number; level: number } => ({ ts, level })
const input = { manualStart: null, now: 1000 }

test('current trio uses its first recorded ding, never an old trio or invented level one', () => {
  const combo = snap(interval(100, A, { endTs: 500 }), interval(500, B))
  const result = guideJourney({ ...input, combo, levels: [ding(200, 2), ding(550, 10), ding(700, 11)] })
  assert.equal(result?.trioKey, 'DRU/ENC/MNK')
  assert.equal(result?.startTs, 550)
  assert.equal(result?.startLevel, 10)
  assert.equal(result?.availableFrom, 500)
  assert.equal(result?.source, 'detected')
})

test('adjacent equal trios join despite slot order, and canonicalization never mutates slots', () => {
  const combo = snap(interval(100, A, { endTs: 500 }), interval(500, [...A].reverse()))
  const result = guideJourney({ ...input, combo, levels: [ding(200, 2), ding(600, 3)] })
  assert.equal(result?.trioKey, 'CLR/WAR/WIZ')
  assert.equal(result?.startTs, 200)
  assert.equal(combo.intervals[0].slots[0].candidates[0], 'WAR')
})

test('unknown and untrustworthy current loadouts cannot name a trio', () => {
  const unknown = interval(100)
  unknown.slots[2].candidates.push('ENC')
  const uncertain = interval(100, A, { levelRegressed: true })
  uncertain.slots.forEach((slot) => { slot.provenance = 'inferred' })
  for (const combo of [snap(unknown), snap(uncertain), snap(interval(100, A.slice(0, 2))),
    { ...snap(interval(100)), ready: false }, snap()]) {
    assert.equal(guideJourney({ ...input, combo, levels: [ding(200, 2)] }), null)
  }
})

test('fuzzy start takes its safe upper edge and ignores future dings', () => {
  const combo = snap(interval(100, A, { startLo: 50, startHi: 200 }))
  const result = guideJourney({ ...input, combo, levels: [ding(150, 2), ding(200, 3), ding(1100, 4)] })
  assert.equal(result?.startTs, 200)
  assert.equal(result?.startLevel, 3)
  assert.equal(result?.availableFrom, 200)
})

test('a level-drop boundary prevents joining the same classes across resets', () => {
  for (const reset of [{ startReason: 'levelDrop' as const }, { startAlso: ['levelDrop' as const] }]) {
    const combo = snap(interval(100, A, { endTs: 500 }), interval(500, A, reset))
    const result = guideJourney({ ...input, combo, levels: [ding(200, 2), ding(550, 2)] })
    assert.equal(result?.startTs, 550)
    assert.equal(result?.availableFrom, 500)
  }
})

test('only the latest regression inside a stated interval belongs to the current run', () => {
  const result = guideJourney({ ...input, combo: snap(interval(100)),
    levels: [ding(200, 20), ding(300, 2), ding(400, 10), ding(600, 2), ding(800, 3)], manualStart: 350 })
  assert.equal(result?.startTs, 600)
  assert.equal(result?.startLevel, 2)
  assert.equal(result?.availableFrom, 600)
  assert.equal(result?.source, 'detected')
})

test('gaps, unknown intervals and another loadout break a previous matching run', () => {
  const unknown = interval(300, A, { endTs: 500 })
  unknown.slots[0].candidates.push('ENC')
  for (const combo of [
    snap(interval(100, A, { endTs: 400 }), interval(500)),
    snap(interval(100, A, { endTs: 300 }), unknown, interval(500)),
    snap(interval(100, A, { endTs: 300 }), interval(300, B, { endTs: 500 }), interval(500))
  ]) {
    const result = guideJourney({ ...input, combo, levels: [ding(200, 2), ding(600, 3)], manualStart: 200 })
    assert.equal(result?.availableFrom, 500)
    assert.equal(result?.startTs, 600)
    assert.equal(result?.source, 'detected')
  }
})

test('a manual restart uses the last known level and can start exactly now', () => {
  const result = guideJourney({ ...input, combo: snap(interval(100)),
    levels: [ding(200, 10), ding(800, 11)], manualStart: input.now })
  assert.equal(result?.source, 'manual')
  assert.equal(result?.startTs, input.now)
  assert.equal(result?.startLevel, 11)
})

test('manual start before first ding is accepted but does not invent a starting level', () => {
  const result = guideJourney({ ...input, combo: snap(interval(100)), levels: [ding(200, 10)], manualStart: 150 })
  assert.equal(result?.source, 'manual')
  assert.equal(result?.startLevel, null)
  assert.equal(result?.startTs, 150)
})

test('invalid manual starts fall back to detection', () => {
  for (const manualStart of [99, 1001, NaN, Infinity]) {
    const result = guideJourney({ ...input, combo: snap(interval(100)), levels: [ding(200, 10)], manualStart })
    assert.equal(result?.source, 'detected')
    assert.equal(result?.startTs, 200)
  }
})

test('no ding exposes identity and a Start run state; a cap ding remains valid', () => {
  const combo = snap(interval(100))
  const empty = guideJourney({ ...input, combo, levels: [] })
  assert.equal(empty?.startTs, null)
  assert.equal(empty?.source, null)
  assert.ok(empty?.reason)
  assert.equal(guideJourney({ ...input, combo, levels: [ding(200, 50)] })?.startLevel, 50)
  const manual = guideJourney({ ...input, combo, levels: [], manualStart: 1000 })
  assert.equal(manual?.source, 'manual')
  assert.equal(manual?.startTs, 1000)
  assert.equal(manual?.startLevel, null)
})

// THE RUN IS MY LOG'S ONLY (owner, 2026-12-06: "remove current trio from developers that makes no sense").
test("the developer's route never shows My log or the run, even with the run's checkbox ticked", () => {
  assert.equal(guideShowsOwnLog('dev', true, true), false)
  assert.equal(guideShowsOwnLog('dev', false, false), false)
})

test('My log shows when picked, whether or not it has rows or a run', () => {
  assert.equal(guideShowsOwnLog('log', false, false), true)
  assert.equal(guideShowsOwnLog('log', true, true), true)
})

test("auto shows My log when it has rows, or a run is on (a run's empty scope keeps its checkbox)", () => {
  assert.equal(guideShowsOwnLog('auto', true, false), true)
  assert.equal(guideShowsOwnLog('auto', false, true), true)
  assert.equal(guideShowsOwnLog('auto', false, false), false)
})

// THE LAST INDICATION (owner, 2026-12-06: "use the standard way we do it, ask them to do /who or use
// the last indication of their classes/race?").
const ALL: ClassAbbr[] = ['WAR', 'CLR', 'WIZ', 'ENC', 'MNK', 'DRU', 'SHM', 'PAL', 'SHD', 'RNG', 'ROG', 'BRD', 'NEC', 'MAG', 'BST', 'BER']
function partial(start: number, known: ClassAbbr[], patch: Partial<ComboInterval> = {}): ComboInterval {
  const open = interval(start, A, { startReason: 'evidenceShift', ...patch })
  open.slots = [
    ...known.map((abbr) => ({ candidates: [abbr], confidence: 1, provenance: 'who' as const, because: [] })),
    ...Array.from({ length: 3 - known.length }, () => ({ candidates: [...ALL], confidence: 0, provenance: 'inferred' as const, because: [] }))
  ]
  return open
}

test('a current stretch that names only part of the trio carries the last trio the log resolved, saying when', () => {
  const combo = snap(interval(100, A, { endTs: 500 }), partial(500, ['WAR']))
  assert.equal(currentTrioKey(combo), 'CLR/WAR/WIZ')
  const result = guideJourney({ ...input, combo, levels: [ding(200, 2), ding(600, 3)] })
  assert.equal(result?.trioKey, 'CLR/WAR/WIZ')
  assert.equal(result?.lastSeen, 500)
  assert.equal(result?.startTs, 200, 'the run counts back from the stretch that named all three')
})

test('a class outside the last trio, or a level drop, since then names no trio: the Guide asks for a /who', () => {
  const changed = snap(interval(100, A, { endTs: 500 }), partial(500, ['ENC']))
  assert.equal(currentTrioKey(changed), null)
  assert.equal(guideJourney({ ...input, combo: changed, levels: [] }), null)
  const reset = snap(interval(100, A, { endTs: 500 }), partial(500, ['WAR'], { startReason: 'levelDrop' }))
  assert.equal(currentTrioKey(reset), null)
})

test('a resolved current stretch never says "last seen"', () => {
  const result = guideJourney({ ...input, combo: snap(interval(100, A)), levels: [ding(200, 2)] })
  assert.equal(result?.lastSeen, undefined)
})
