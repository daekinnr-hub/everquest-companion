// The Gaps tab's Days back (default 60) says what it keeps off the list (owner, 2026-12-15: nothing is hidden
// without a way back): "N hidden: older than 60 days · Show", and Show sets Days back just far enough to bring the
// counted rows back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { doneKey, type GapRow, type GapsSnap } from '../src/shared/gaps'
import { cutoffOf, gapsSince, stampKeyOf } from '../src/shared/gapsAllCharacters'
import { playerNames } from '../src/shared/gapPlayers'
import { daysHiddenRows, daysToShow, outsideWindow } from '../src/shared/gapsDaysHidden'
import { gapLaterRules } from '../src/shared/gapPlayersHidden'

const row = (domain: GapRow['domain'], name: string, last: string): GapRow => ({
  domain,
  name,
  kinds: ['looted'],
  count: 1,
  first: last,
  last,
  details: { samples: [] }
})

const snap = (rows: GapRow[]): GapsSnap => ({ rows, totals: {} }) as unknown as GapsSnap

const TODAY = new Date(2026, 11, 16, 9, 30)
const CUT = cutoffOf(60, new Date(2026, 11, 16))

const LIVE = snap([
  row('item', 'Old Ring', '2026-09-01 10:00:00'),
  row('item', 'New Ring', '2026-12-10 10:00:00'),
  row('mob', 'Kamas', '2026-08-01 10:00:00'),
  row('mob', 'a kobold', '2026-07-01 10:00:00'),
  row('item', 'Undated Gem', '')
])
/** Another character saw the old ring again inside the window, and an older sword. */
const ALT = snap([row('item', 'Old Ring', '2026-12-01 10:00:00'), row('item', 'Old Sword', '2026-06-15 10:00:00')])

test('the rows Days back alone keeps off, once each, never one the list still shows', () => {
  const kept = gapsSince(LIVE, CUT.stamp).rows
  const older = outsideWindow([LIVE], kept, CUT.stamp)
  assert.deepEqual(older.map((r) => r.name).sort(), ['Kamas', 'Old Ring', 'a kobold'])
  // Under All characters the alt's newer sighting keeps Old Ring on the list.
  const joinedKept = [...kept, row('item', 'Old Ring', '2026-12-01 10:00:00')]
  const joined = outsideWindow([LIVE, ALT], joinedKept, CUT.stamp)
  assert.deepEqual(joined.map((r) => r.name).sort(), ['Kamas', 'Old Sword', 'a kobold'])
  assert.deepEqual(outsideWindow([LIVE, LIVE], kept, CUT.stamp).length, 3, 'a row two sources hold is counted once')
})

test('the count follows the view on screen: domain, search, zone and the marked players', () => {
  const older = outsideWindow([LIVE], gapsSince(LIVE, CUT.stamp).rows, CUT.stamp)
  const view = { domain: 'mob' as const, query: '', zone: null }
  assert.equal(daysHiddenRows(older, playerNames([], []), view).length, 2)
  assert.equal(daysHiddenRows(older, playerNames(['kamas'], []), view).length, 1, 'a marked player is hidden by its mark, not the window')
  assert.equal(daysHiddenRows(older, playerNames([], []), { ...view, query: 'kob' }).length, 1)
  assert.equal(daysHiddenRows(older, playerNames([], []), { ...view, domain: 'item' }).length, 1)
})

test('Show sets Days back just far enough, and that window brings every counted row back', () => {
  const older = outsideWindow([LIVE], gapsSince(LIVE, CUT.stamp).rows, CUT.stamp)
  const days = daysToShow(older, TODAY)
  assert.equal(days, 168, 'from 2026-07-01 to 2026-12-16')
  const wider = gapsSince(LIVE, cutoffOf(days, new Date(2026, 11, 16)).stamp)
  assert.equal(wider.rows.length, LIVE.rows.length, 'every row is back')
  assert.equal(outsideWindow([LIVE], wider.rows, cutoffOf(days, new Date(2026, 11, 16)).stamp).length, 0)
  assert.equal(daysToShow([], TODAY), 1)
  assert.equal(daysToShow([row('item', 'Ancient', '1990-01-01 00:00:00')], TODAY), 3650, 'clamped to the field\'s top')
})

test('Show counts days on the cut\'s own clock: at 22:00 a row 76 days back at 10:00 needs 77 (review 2026-12-16)', () => {
  const at = (now: Date, daysBack: number, hour: number): string => {
    const d = new Date(now.getTime())
    d.setDate(d.getDate() - daysBack)
    d.setHours(hour, 0, 0, 0)
    return stampKeyOf(d)
  }
  const evening = new Date(2026, 11, 16, 22, 0, 0)
  const morningRow = snap([row('item', 'Old Ring', at(evening, 76, 10))])
  const older = outsideWindow([morningRow], gapsSince(morningRow, cutoffOf(60, evening).stamp).rows, cutoffOf(60, evening).stamp)
  assert.equal(older.length, 1)
  const days = daysToShow(older, evening)
  assert.equal(days, 77, 'whole days from midnight said 76, a cut at 22:00 that still left it out')
  assert.equal(gapsSince(morningRow, cutoffOf(days, evening).stamp).rows.length, 1, 'Show brings it back')
  assert.equal(gapsSince(morningRow, cutoffOf(days - 1, evening).stamp).rows.length, 0, 'and no fewer days would')
  // The other way round: at 10:00 a row 76 days back at 22:00 needs only 76.
  const morning = new Date(2026, 11, 16, 10, 0, 0)
  const eveningRow = snap([row('item', 'Old Ring', at(morning, 76, 22))])
  const back = daysToShow(eveningRow.rows, morning)
  assert.equal(back, 76)
  assert.equal(gapsSince(eveningRow, cutoffOf(back, morning).stamp).rows.length, 1)
  // Across the spring clock change (2026-03-08 in the US; one calendar day either way where there is none).
  const spring = snap([row('item', 'Old Ring', '2026-03-01 23:30:00')])
  const april = new Date(2026, 3, 1, 23, 0, 0)
  const span = daysToShow(spring.rows, april)
  assert.equal(gapsSince(spring, cutoffOf(span, april).stamp).rows.length, 1)
  assert.equal(gapsSince(spring, cutoffOf(span - 1, april).stamp).rows.length, 0)
})

test('the count holds only rows Show would bring back: the Done marks and the Show picker still apply (review 2026-12-16)', () => {
  // Ninety days back, past a 60-day window: one done row and one open one.
  const old = (name: string): GapRow => row('mob', name, '2026-09-17 12:00:00')
  const rows = [old('a done gnoll'), old('an open gnoll')]
  const older = outsideWindow([snap(rows)], [], CUT.stamp)
  assert.equal(older.length, 2)
  const view = { domain: 'mob' as const, query: '', zone: null }
  const rules = { show: 'all' as const, ctx: {}, held: null, hideUncertain: false }
  const done = new Set([doneKey(rows[0]!)])
  const withDone = { ...view, later: (r: readonly GapRow[]) => gapLaterRules(r, { ...rules, done }) }
  assert.deepEqual(daysHiddenRows(older, playerNames([], []), withDone).map((r) => r.name), ['an open gnoll'], 'a done row stays hidden after Show: not counted')
  const showDone = { ...view, later: (r: readonly GapRow[]) => gapLaterRules(r, { ...rules, done: null }) }
  assert.equal(daysHiddenRows(older, playerNames([], []), showDone).length, 2, 'Show done on: both come back')
  const ready = { ...view, later: (r: readonly GapRow[]) => gapLaterRules(r, { ...rules, show: 'ready', ready: () => false, done: null }) }
  assert.equal(daysHiddenRows(older, playerNames([], []), ready).length, 0, 'Show: Ready, and none is ready')
})
