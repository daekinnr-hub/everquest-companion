// The PURE half of the manual base-rung clear (see docs/plans/boss-lockout-credit-and-manual-clear.md
// section 2a). No DOM, no localStorage object — every function here takes plain values, which is
// what makes it a node test. The storage/React half is useWeekClears.ts, proven in
// tests/e2e/bosses-week.e2e.mts.
//
// Run: `npm test`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  bossClearKey,
  nextWeekClearsOnToggle,
  parseWeekClears,
  serializeWeekClears,
  weekClearsStorageKey
} from '../src/renderer/src/features/bosses/weekClears'
import {
  hasCreditedAmbiguousKill,
  lockoutWindow,
  manualClearIsLiveThisWeek,
  tierLadder,
  tierLocks,
  withManualBaseLock,
  type TierLock
} from '../src/renderer/src/features/bosses/lockout'
import { defeatedThisWeek } from '../src/renderer/src/features/bosses/rosterFilter'
import type { TargetStatus } from '../src/renderer/src/features/bosses/bossStatus'
import type { KillTierRun } from '../src/shared/types'

// A Wednesday, comfortably inside one Pacific lockout week (reset is Tue 08:00 America/Los_Angeles).
const WED = Date.UTC(2026, 8, 2, 20, 0, 0)
const week = lockoutWindow(WED)

function run(over: Partial<KillTierRun>): KillTierRun {
  return { count: 1, firstTs: 0, lastTs: 0, credited: 0, lastCreditedTs: 0, ...over }
}

test('bossClearKey is trim + lowercase', () => {
  assert.equal(bossClearKey('  Lord Nagafen '), 'lord nagafen')
})

test('weekClearsStorageKey namespaces by character and degrades to "unknown"', () => {
  assert.equal(weekClearsStorageKey('Drammin_qeynos'), 'eq.bosses.weekClears.Drammin_qeynos')
  assert.equal(weekClearsStorageKey(null), 'eq.bosses.weekClears.unknown')
})

test('parseWeekClears degrades anything that is not a {string: number} map to {}', () => {
  assert.deepEqual(parseWeekClears(null), {})
  assert.deepEqual(parseWeekClears('not json'), {})
  assert.deepEqual(parseWeekClears('[1,2,3]'), {})
  assert.deepEqual(parseWeekClears('{"lord nagafen":"soon"}'), {})
  assert.deepEqual(parseWeekClears('{"lord nagafen":123}'), { 'lord nagafen': 123 })
})

test('serializeWeekClears round-trips', () => {
  const w = { 'lord nagafen': 111, 'lady vox': 222 }
  assert.deepEqual(parseWeekClears(serializeWeekClears(w)), w)
})

// The liveness-aware toggle (whole-branch review, Critical 2). WED and NOW are inside `week`;
// STALE is a mark made one lockout week earlier, which renders as an open rung.
const STALE = WED - 7 * 24 * 3600_000
const NOW = WED + 3600_000

test('nextWeekClearsOnToggle: an absent mark + click sets a fresh timestamp (rung will green)', () => {
  const next = nextWeekClearsOnToggle({}, 'lord nagafen', week, NOW)
  assert.deepEqual(next, { 'lord nagafen': NOW })
  assert.equal(manualClearIsLiveThisWeek(next['lord nagafen'], week), true)
})

test('nextWeekClearsOnToggle: a LIVE mark (this week) + click clears it', () => {
  assert.deepEqual(
    nextWeekClearsOnToggle({ 'lord nagafen': WED }, 'lord nagafen', week, NOW),
    {}
  )
})

test('nextWeekClearsOnToggle: a STALE mark (last week) + click sets a fresh this-week timestamp in ONE step', () => {
  const next = nextWeekClearsOnToggle({ 'lord nagafen': STALE }, 'lord nagafen', week, NOW)
  // NOT deleted — that is the Critical 2 bug. The stale key is overwritten with `nowMs`.
  assert.deepEqual(next, { 'lord nagafen': NOW })
  assert.equal(manualClearIsLiveThisWeek(next['lord nagafen'], week), true)
})

test('nextWeekClearsOnToggle does not mutate its input', () => {
  const before = { a: STALE, b: WED }
  nextWeekClearsOnToggle(before, 'b', week, NOW)
  assert.deepEqual(before, { a: STALE, b: WED })
  nextWeekClearsOnToggle(before, 'c', week, NOW)
  assert.deepEqual(before, { a: STALE, b: WED })
})

test('manualClearIsLiveThisWeek is true only for a mark made in the current lockout week', () => {
  assert.equal(manualClearIsLiveThisWeek(WED, week), true)
  assert.equal(manualClearIsLiveThisWeek(undefined, week), false)
  // one week earlier — a stale mark
  assert.equal(manualClearIsLiveThisWeek(WED - 7 * 24 * 3600_000, week), false)
})

test('hasCreditedAmbiguousKill sees a credited open-world or unknown run in-window and nothing else', () => {
  const inWin = week.start + 3600_000
  assert.equal(
    hasCreditedAmbiguousKill({ [-1]: run({ lastCreditedTs: inWin }) }, week),
    true
  )
  assert.equal(
    hasCreditedAmbiguousKill({ [-2]: run({ lastCreditedTs: inWin }) }, week),
    true
  )
  // a real difficulty tier does not count — that path is not ambiguous
  assert.equal(
    hasCreditedAmbiguousKill({ 0: run({ lastCreditedTs: inWin }) }, week),
    false
  )
  // an uncredited open-world run (a stranger's kill) does not count
  assert.equal(
    hasCreditedAmbiguousKill({ [-1]: run({ lastCreditedTs: 0 }) }, week),
    false
  )
  // last week's credited kill does not count
  assert.equal(
    hasCreditedAmbiguousKill({ [-1]: run({ lastCreditedTs: week.start - 1 }) }, week),
    false
  )
})

test('tierLadder without a manual arg is unchanged — five rungs, base first', () => {
  const rungs = tierLadder([])
  assert.deepEqual(
    rungs.map((r) => [r.tier, r.cleared]),
    [[0, false], [1, false], [2, false], [3, false], [4, false]]
  )
})

test('tierLadder merges a live manual base clear as a normal green rung', () => {
  const rungs = tierLadder([], WED)
  assert.deepEqual(rungs[0], { tier: 0, cleared: true, ts: WED, manual: true })
  // the other four are untouched
  assert.equal(rungs[1].cleared, false)
})

test('a real tier-0 lock wins over a manual mark (no double, no manual flag)', () => {
  const lock: TierLock = { tier: 0, ts: 12345 }
  const rungs = tierLadder([lock], WED)
  assert.deepEqual(rungs[0], { tier: 0, cleared: true, ts: 12345 })
})

// ── a hand-marked base rung is a lock everywhere the week is read ───────────────────────────
//
// The rung went green, but the tally, "Defeated only" and the card chip read `tierLocks` alone, so
// a hand-cleared boss stayed "open" in all three. useLockoutWeek's `lockOf` now folds the live mark
// in through `withManualBaseLock`, and every one of them reads `lockOf`.

test('withManualBaseLock adds a tier-0 lock for a live mark, flagged manual', () => {
  const d3: TierLock = { tier: 3, ts: 999 }
  assert.deepEqual(withManualBaseLock([d3], WED), [{ tier: 0, ts: WED, manual: true }, d3])
})

test('withManualBaseLock: no mark, or a real tier-0 lock, leaves the locks as they were', () => {
  const locks: TierLock[] = [{ tier: 2, ts: 5 }]
  assert.equal(withManualBaseLock(locks, undefined), locks)
  const real: TierLock[] = [{ tier: 0, ts: 12345 }]
  assert.equal(withManualBaseLock(real, WED), real)
})

test('the ladder over folded locks still says the base rung was marked by hand', () => {
  const rungs = tierLadder(withManualBaseLock([], WED), WED)
  assert.deepEqual(rungs[0], { tier: 0, cleared: true, ts: WED, manual: true })
  assert.equal(rungs.filter((r) => r.cleared).length, 1)
})

test('"Defeated this week" keeps a boss whose only clear is the hand mark', () => {
  // An open-world kill this week (no lock of its own) plus a live base mark.
  const s = { tiers: { [-1]: run({ lastCreditedTs: WED }) } } as unknown as TargetStatus
  const killsOnly = (t: TargetStatus): TierLock[] => tierLocks(t.tiers, week)
  const withMark = (t: TargetStatus): TierLock[] => withManualBaseLock(killsOnly(t), WED)
  assert.equal(defeatedThisWeek(killsOnly)(s), false)
  assert.equal(defeatedThisWeek(withMark)(s), true)
})

test('raid resume (patch 10-13): a second kill of a boss already cleared this week is the same clear, not a new one', () => {
  // Rejoining a group mate's resumed raid can kill a boss you already killed (no loot from it).
  // The kill record folds both kills into one tier run (count 2, credited 2); the week reads one
  // lock per boss per difficulty, so the rejoin moves only the rung's date.
  const thu = WED + 86_400_000
  const tiers = { 0: run({ count: 2, credited: 2, firstTs: WED, lastTs: thu, lastCreditedTs: thu }) }
  const locks = tierLocks(tiers, week)
  assert.deepEqual(locks, [{ tier: 0, ts: thu }])
  assert.equal(tierLadder(locks).filter((r) => r.cleared).length, 1)
})

// The patch notes' reset: Tuesday 8 AM on the Pacific wall clock, daylight saving included (2026-12-12). DST ended
// Sunday 2026-11-01, so the reset before it is 15:00 UTC (PDT) and the one after it 16:00 UTC (PST).
test('the lockout week turns at Tuesday 8 AM Pacific, PDT before the change and PST after it', () => {
  const across = lockoutWindow(Date.UTC(2026, 9, 30, 12)) // Friday Oct 30
  assert.equal(across.start, Date.UTC(2026, 9, 27, 15))
  assert.equal(across.next, Date.UTC(2026, 10, 3, 16))
  assert.equal(across.next - across.start, 169 * 3600_000, 'the week holding the change is an hour longer')
  const winter = lockoutWindow(Date.UTC(2026, 11, 8, 15, 59)) // Tue Dec 8, 07:59 PST: the old week still
  assert.equal(winter.start, Date.UTC(2026, 11, 1, 16))
  assert.equal(lockoutWindow(Date.UTC(2026, 11, 8, 16)).start, Date.UTC(2026, 11, 8, 16), '08:00 PST opens the new one')
})
