// The Event log's voidling note (src/shared/voidlingHail.ts; owner, 2026-12-12: "if a user hails a voidling, and we
// don't have the data for it, we should put a note in the event log for them to /loc hail /loc after"). The engine's
// half (a live hail is a row, history and chat are not) is event_feed_voidling.rs's cargo tests.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasVoidlingHail, withVoidlingNotes } from '../src/shared/voidlingHail'
import { VOIDLING_SEED, type VoidlingVisit } from '../src/shared/voidlings'
import { screenshotLabel } from '../src/renderer/src/overlay/feedGapTags'
import type { FeedEvent } from '../src/shared/types'

const T = new Date('2026-12-12T14:00:00').getTime()
const MIN = 60_000
const hail = (ts: number, id = `f${String(ts)}`): FeedEvent => ({ id, kind: 'voidling', ts, title: 'Voidling' })
/** Paineel: the seed and the wiki name its voidling, neither with a /loc. */
const visit = (o: Partial<VoidlingVisit> = {}): VoidlingVisit => ({ zone: 'Paineel', ts: T, last: T + 2_000, n: 3, ...o })
const notes = (feed: FeedEvent[], visits: VoidlingVisit[]): (string | undefined)[] => withVoidlingNotes(feed, visits).map((e) => e.voidlingNote)
const LOC: [number, number, number] = [100, 200, 3]

test('a hail of a voidling with no known /loc asks for one, in the overlay\'s short mark', () => {
  const [row] = withVoidlingNotes([hail(T)], [visit()])
  assert.equal(row.voidlingNote, 'ask')
  assert.equal(screenshotLabel(row, new Set()), 'spot not known yet · type /loc, hail it, then /loc again')
})

test('one note per visit, on its first hail, whatever the feed order', () => {
  const long = visit({ last: T + 5 * MIN })
  const shown = withVoidlingNotes([hail(T + 5 * MIN), hail(T + 2 * MIN), hail(T)], [long])
  assert.deepEqual(shown.map((e) => e.ts), [T])
})

test('a second visit is a second note', () => {
  const later = visit({ ts: T + 60 * MIN, last: T + 60 * MIN })
  assert.deepEqual(notes([hail(T + 60 * MIN), hail(T)], [visit(), later]), ['ask', 'ask'])
})

test('a /loc after the hail turns it into "spot saved"', () => {
  const [row] = withVoidlingNotes([hail(T)], [visit({ loc: LOC, locTs: T + 10_000 })])
  assert.equal(row.voidlingNote, 'saved')
  assert.equal(screenshotLabel(row, new Set()), 'spot saved')
})

test('a /loc typed just before the hail, or in the same second, leaves nothing to say', () => {
  assert.deepEqual(notes([hail(T)], [visit({ loc: LOC, locTs: T - 5_000 })]), [])
  assert.deepEqual(notes([hail(T)], [visit({ loc: LOC, locTs: T })]), [])
})

test('a spot already known from your own log, the wiki or the seed asks nothing, and a new /loc there says nothing', () => {
  const old = visit({ ts: T - 999 * MIN, last: T - 999 * MIN, loc: LOC, locTs: T - 999 * MIN })
  assert.deepEqual(notes([hail(T)], [old, visit()]), [])
  assert.deepEqual(notes([hail(T)], [old, visit({ loc: LOC, locTs: T + 5_000 })]), [])
  assert.ok(VOIDLING_SEED.some((e) => e.zone === 'The Skyfire Mountains' && e.loc !== undefined))
  assert.deepEqual(notes([hail(T)], [visit({ zone: 'The Skyfire Mountains' })]), [])
})

test('a later visit that places the voidling takes the older note down', () => {
  const later = visit({ ts: T + 60 * MIN, last: T + 60 * MIN, loc: LOC, locTs: T + 61 * MIN })
  const shown = withVoidlingNotes([hail(T + 60 * MIN), hail(T)], [visit(), later])
  assert.deepEqual(shown.map((e) => [e.ts, e.voidlingNote]), [[T + 60 * MIN, 'saved']])
})

test('several raids in one zone: any known spot answers until the game names the raid, then only that raid\'s', () => {
  const yael = visit({ ts: T - 999 * MIN, last: T - 999 * MIN, raid: 'Master Yael', loc: LOC, locTs: T - 999 * MIN })
  assert.deepEqual(notes([hail(T)], [yael, visit()]), [], 'no raid named yet')
  assert.deepEqual(notes([hail(T)], [yael, visit({ raid: 'Master Yael' })]), [])
  assert.deepEqual(notes([hail(T)], [yael, visit({ raid: 'Another Boss' })]), ['ask'], "every known spot is another raid's")
  const untied = { ...yael, raid: undefined }
  assert.deepEqual(notes([hail(T)], [untied, visit({ raid: 'Another Boss' })]), [], "a spot tied to no raid is the zone's")
})

test('never for the voidling inside a raid, nor for a hail with no visit filed', () => {
  assert.deepEqual(notes([hail(T)], [visit({ zone: "Nagafen's Lair - Group 4 (Refined)", inside: true })]), [])
  assert.deepEqual(notes([hail(T)], []), [])
  assert.deepEqual(notes([hail(T)], [visit({ ts: T - 60 * MIN, last: T - 59 * MIN })]), [])
})

test('the other rows pass through untouched, and the visits are read only when a hail is there', () => {
  const con: FeedEvent = { id: 'f9', kind: 'con', ts: T, title: 'a gnoll' }
  assert.deepEqual(withVoidlingNotes([hail(T), con], []), [con])
  assert.equal(hasVoidlingHail([con]), false)
  assert.equal(hasVoidlingHail([con, hail(T)]), true)
})
