// A clock whose place you left is a range (fork #33): the estimate, and how late the mob can be if
// nobody stayed in the zone. MEASURED.md, "A zone nobody is in runs its respawns slower".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  orderRespawnRows,
  respawnClockLabel,
  respawnProvenance,
  respawnReading,
  type RespawnRow,
  type RespawnSnap
} from '../src/shared/respawn'
import { respawnIsRange, respawnLatestMs } from '../src/shared/respawnLate'
import { respawnAlertsDue } from '../src/shared/respawnAlert'
import { respawnCellLabel } from '../src/shared/respawnTiers'
import { mergeRespawn } from '../src/shared/logArchive/mergeRespawn'
import { timerPinLabels } from '../src/renderer/src/features/maps/respawnPins'
import { fmtDuration } from '../src/renderer/src/features/buffs/format'

const T0 = 1_797_000_000_000
const MIN = 60_000
/** The crypt caretaker's 21m 30s, killed at T0. */
const row = (over: Partial<RespawnRow> = {}): RespawnRow => ({
  id: 'the ruins of sebilis [instance 3956]::crypt caretaker',
  key: 'crypt caretaker',
  display: 'crypt caretaker',
  zone: 'The Ruins of Sebilis [instance 3956]',
  baseTs: T0,
  basis: 'death',
  source: 'custom',
  samples: 0,
  kills: 1,
  estimateMs: 21.5 * MIN,
  customMs: 21.5 * MIN,
  ...over
})
const label = (r: RespawnRow, now: number): string => respawnClockLabel(r, now, fmtDuration)

test('never left: one number, as before', () => {
  assert.equal(label(row(), T0 + 10 * MIN), '11m 30s')
  assert.equal(respawnReading(row(), T0 + 10 * MIN).lateMs, undefined)
})

test('ten minutes out: the earliest and the latest, then now to the latest, then due from the latest', () => {
  const r = row({ awayMs: 10 * MIN })
  assert.equal(label(r, T0 + 12 * MIN), '9:30 to 12:12')
  assert.equal(label(r, T0 + 22 * MIN), 'now to 2:12')
  assert.equal(respawnReading(r, T0 + 22 * MIN).due, true, 'the clock itself does not move')
  assert.equal(label(r, T0 + 25 * MIN), 'due 48s ago')
  assert.equal(respawnLatestMs(respawnReading(r, T0 + 25 * MIN)), undefined)
})

test("the reporter's 28 minutes is inside the range of a clock left for most of it", () => {
  const r = row({ awayMs: 24 * MIN })
  const latest = 21.5 * MIN + (respawnReading(r, T0 + 25 * MIN).lateMs ?? 0)
  assert.ok(Math.abs(latest - 28 * MIN) < 30_000, String(latest / MIN))
})

test('out right now: the far end grows with the time out, and no further than out for all of it', () => {
  const r = row({ awaySince: T0 + MIN })
  assert.equal(label(r, T0 + MIN), '20m 30s', 'a step out is not a range yet')
  assert.equal(label(r, T0 + 11 * MIN), '10:30 to 13:12')
  const all = respawnReading(row({ awayMs: 600 * MIN }), T0 + 22 * MIN).lateMs ?? 0
  assert.ok(Math.abs(all - (21.5 * MIN * 0.27) / 0.73) < 1000)
})

test('a short step out, a seen mob and an hour-long respawn stay one thing', () => {
  assert.equal(label(row({ awayMs: 40_000 }), T0 + 10 * MIN), '11m 30s')
  const seen = row({ awayMs: 10 * MIN, seenTs: T0 + 21 * MIN, seenVia: 'combat' })
  assert.equal(label(seen, T0 + 21 * MIN + 1), 'UP')
  assert.equal(respawnIsRange(respawnReading(seen, T0 + 21 * MIN + 1)), false)
  const long = row({ awayMs: 30 * MIN, estimateMs: 60 * MIN, customMs: 60 * MIN })
  assert.equal(label(long, T0 + 40 * MIN), '20m 00s')
})

test('the row says why for as long as it is a range, and the hover says which time is which', () => {
  const r = row({ awayMs: 10 * MIN })
  assert.equal(respawnIsRange(respawnReading(r, T0 + 12 * MIN)), true)
  assert.equal(respawnIsRange(respawnReading(r, T0 + 25 * MIN)), false)
  assert.match(respawnProvenance(r, fmtDuration), /An empty zone respawns slower/)
  assert.doesNotMatch(respawnProvenance(row(), fmtDuration), /empty zone/)
})

test('the overlay cell and the map pin draw the same range', () => {
  const r = row({ awayMs: 10 * MIN })
  assert.equal(respawnCellLabel(r, T0 + 12 * MIN), '9:30-12:12')
  assert.equal(respawnCellLabel(r, T0 + 22 * MIN), '0:00-2:12')
  assert.equal(respawnCellLabel(r, T0 + 26 * MIN), 'up 2m')
  const pin = { id: r.id, display: r.display, row: r, pins: [] } as unknown as Parameters<typeof timerPinLabels>[0]
  assert.match(timerPinLabels(pin, T0 + 12 * MIN).text, /respawns in 9:30 to 12:12$/)
  assert.equal(timerPinLabels(pin, T0 + 22 * MIN).clock, 'due')
})

test('the alert fires for the first time and says it is the earliest', () => {
  const at = T0 + 21.5 * MIN - 20_000
  const snap = (r: RespawnRow): RespawnSnap =>
    ({ v: 4, zone: r.zone, rows: [r], recent: [], prefs: { watches: [{ key: r.key, display: r.display }] } }) as RespawnSnap
  const when = (r: RespawnRow): string | undefined => respawnAlertsDue(snap(r), 20, at - 500, at + 500)[0]?.captures.when
  assert.equal(when(row()), 'in 20 seconds')
  assert.equal(when(row({ awayMs: 10 * MIN })), 'in 20 seconds at the earliest')
})

test('a clock left behind in an archive carries no time out; a live one keeps its own', () => {
  const snap = (rows: RespawnRow[]): RespawnSnap =>
    ({ v: 4, zone: 'Cabilis', rows, recent: [], prefs: { watches: [{ key: 'crypt caretaker', display: 'crypt caretaker' }] } }) as RespawnSnap
  const old = row({ awayMs: 5 * MIN, awaySince: T0 + 9 * MIN })
  const only = mergeRespawn(snap([old]), snap([]))?.rows[0]
  assert.equal(only?.awayMs, undefined)
  assert.equal(only?.awaySince, undefined)
  const joined = mergeRespawn(snap([old]), snap([row({ baseTs: T0 + 30 * MIN, awayMs: MIN })]))?.rows[0]
  assert.equal(joined?.awayMs, MIN)
  assert.equal(joined?.awaySince, undefined)
})

test('order still follows the first time', () => {
  const a = row({ id: 'a', display: 'a', awayMs: 20 * MIN })
  const b = row({ id: 'b', display: 'b', baseTs: T0 + MIN })
  assert.deepEqual(orderRespawnRows([b, a], T0 + 2 * MIN).map((r) => r.id), ['a', 'b'])
})
