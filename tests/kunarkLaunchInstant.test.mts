// THE KUNARK LAUNCH IS ONE INSTANT (owner, 2026-12-07: "make the flag change from midnight to the START time
// of the upgrade/outage"): 2026-12-08 06:00 PST = 14:00 UTC, the moment the official notice says the
// servers come down. Since the date flag came out (2026-12-08) the instant is history only: a log line's
// own date (`afterKunarkLaunch`, `levelCapOn`), never today's clock. The same for every player whatever the PC's zone. Run under several TZ values
// (America/Los_Angeles, America/New_York, UTC) to prove it: nothing here may depend on the zone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ITEM_TIER_CAP, KUNARK_LAUNCH, LEVEL_CAP, afterKunarkLaunch, levelCapOn } from '../src/shared/planner/statCaps'
import { parseEqTimestamp } from '../src/shared/spellKey'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number): string => String(n).padStart(2, '0')

/** The stamp EverQuest would write at `ms` on this PC: its own wall clock, no zone. */
function stampAt(ms: number): string {
  const d = new Date(ms)
  const time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
  return `${WEEKDAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${two(d.getDate())} ${time} ${String(d.getFullYear())}`
}

test('the launch is 2026-12-08 14:00:00 UTC (06:00 PST, 09:00 EST), whatever zone the test runs in', () => {
  assert.equal(KUNARK_LAUNCH.toISOString(), '2026-12-08T14:00:00.000Z')
  assert.equal(KUNARK_LAUNCH.getTime(), 1_796_738_400_000, 'the engine copy, epoch.rs KUNARK_LAUNCH_MS')
  assert.equal(afterKunarkLaunch(KUNARK_LAUNCH.getTime() - 1), false)
  assert.equal(afterKunarkLaunch(KUNARK_LAUNCH.getTime()), true)
  assert.equal(afterKunarkLaunch(Date.parse('2026-12-08T05:59:59-08:00')), false, '05:59:59 PST')
  assert.equal(afterKunarkLaunch(Date.parse('2026-12-08T06:00:00-08:00')), true, '06:00 PST')
  assert.equal(afterKunarkLaunch(Date.parse('2026-12-08T08:59:59-05:00')), false, '08:59:59 EST')
  assert.equal(afterKunarkLaunch(Date.parse('2026-12-08T09:00:00-05:00')), true, '09:00 EST')
  assert.equal(afterKunarkLaunch(new Date(2026, 11, 8, 0, 0, 0).getTime()), false, 'local midnight of Dec 8 is no longer the switch')
})

test('the caps are the Kunark ones; a log line before the instant is judged by the cap of its day', () => {
  assert.equal(LEVEL_CAP, 55)
  assert.equal(ITEM_TIER_CAP, 11)
  assert.equal(levelCapOn(KUNARK_LAUNCH.getTime() - 1000), 50)
  assert.equal(levelCapOn(KUNARK_LAUNCH), 55)
})

test("a log line's local stamp reads into the same instant on this PC: its last pre-launch second is pre-Kunark", () => {
  const at = stampAt(KUNARK_LAUNCH.getTime())
  const before = stampAt(KUNARK_LAUNCH.getTime() - 1000)
  assert.equal(parseEqTimestamp(at), KUNARK_LAUNCH.getTime(), `${at} on this PC`)
  assert.equal(afterKunarkLaunch(parseEqTimestamp(before)), false, before)
  assert.equal(afterKunarkLaunch(parseEqTimestamp(at)), true, at)
})
