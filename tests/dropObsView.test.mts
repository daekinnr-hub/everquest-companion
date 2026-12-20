// The words the "Send my loot to the wiki" card shows (features/preferences/dropObsView.ts;
// requirements/drop-db-submit.md, 2026-11-24 row): a count and a rough time left while sending,
// plain reasons instead of wiki codes, and the setup stage that decides what the card asks for.
// 2026-11-28 row: the progress bar (sent / total, time left) and the optional title-bar item.
// 2026-12-05 rows: main reckons the time left (`msLeft`: a batch every 30 s, a steady trickle,
// within the wiki's hourly allowance; drain.ts `sendMsLeft`, pinned in tests/dropObsPacing.test.mts);
// the card formats it, and says why the bar sits still when the next batch is more than a minute
// off, in words about spacing, never about a burst.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ago, errorWords, keptLabel, keptReason, progressView, sendBar, setupStage, shortTimeLeft, timeLeft, titleChipView } from '../src/renderer/src/features/preferences/dropObsView'
import type { DropObsStatus } from '../src/shared/dropObs'

const NOW = Date.UTC(2026, 10, 24, 15, 0, 0)
const MIN = 60_000

function st(over: Partial<DropObsStatus> = {}): DropObsStatus {
  return {
    mode: 'off',
    sendingNow: false,
    username: 'Kal@Companion',
    hasPassword: true,
    encryptionAvailable: true,
    ready: 0,
    readyKills: 0,
    inFlight: 0,
    delivered: 0,
    deliveredKills: 0,
    kept: 0,
    lastError: null,
    stopped: null,
    nextAttemptAt: 0,
    lastSuccessAt: 0,
    msLeft: 0,
    signedInAs: 'Kal',
    keptItems: [],
    creditName: false,
    creditAs: '',
    ...over
  }
}

test('setup stage: nothing saved, saved but never signed in, signed in', () => {
  assert.equal(setupStage(st({ hasPassword: false, username: '', signedInAs: '' })), 'no-sign-in')
  assert.equal(setupStage(st({ hasPassword: false })), 'no-sign-in')
  assert.equal(setupStage(st({ signedInAs: '' })), 'not-signed-in')
  assert.equal(setupStage(st()), 'signed-in')
})

test('off: the count that turning it on would send, never a wiki code', () => {
  assert.deepEqual(progressView(st({ ready: 1234 }), NOW), { tone: 'info', headline: '1,234 loot reports from your log are ready to send.', detail: 'Choose how to send them above.' })
  assert.equal(progressView(st({ ready: 1 }), NOW).headline, '1 loot report from your log is ready to send.')
  assert.equal(progressView(st({ ready: 0 }), NOW).headline, 'No loot or kill reports waiting.')
  assert.equal(progressView(st({ ready: null }), NOW).headline, 'Waiting for your log to load.')
})

test('sending: what is left (the batch in flight counted) and roughly how long', () => {
  const v = progressView(st({ mode: 'background', ready: 900, inFlight: 100, delivered: 340, lastSuccessAt: NOW - 5 * 60_000 }), NOW)
  assert.equal(v.tone, 'busy')
  assert.equal(v.headline, 'Sending… 1,000 to go.')
  assert.equal(v.detail, '340 reports sent so far · last sent 5 minutes ago')
})

test('caught up: done, with what went and when', () => {
  const v = progressView(st({ mode: 'background', ready: 0, delivered: 1, lastSuccessAt: NOW - 10_000 }), NOW)
  assert.equal(v.tone, 'done')
  assert.match(v.headline, /^All caught up/)
  assert.equal(v.detail, '1 report sent so far · last sent just now')
})

test('a retry waiting says why in words and when it tries again', () => {
  const v = progressView(st({ mode: 'background', ready: 50, lastError: 'eoz-rate-limit', nextAttemptAt: NOW + 120_000 }), NOW)
  assert.equal(v.tone, 'warn')
  assert.match(v.headline, /^The wiki asked the app to slow down\. Trying again at /)
  assert.equal(v.detail, '50 left')
})

test('a stop leads with the reason main gave, ahead of everything else', () => {
  const v = progressView(st({ mode: 'background', ready: 50, stopped: 'The wiki signed this session out. Press Sign in again.' }), NOW)
  assert.equal(v.tone, 'warn')
  assert.equal(v.headline, 'Sending stopped. The wiki signed this session out. Press Sign in again.')
})

test('error and refusal codes become words', () => {
  assert.equal(errorWords('eqc-network'), 'Could not reach the wiki')
  assert.equal(errorWords('eqc-http-503'), 'The wiki is busy')
  assert.equal(errorWords('eoz-capacity'), 'The wiki is busy')
  assert.equal(errorWords('maxlag'), 'The wiki is busy', 'the database lags: the maxlag=5 courtesy')
  assert.equal(errorWords('eqc-http-429'), 'The wiki asked the app to slow down')
  assert.match(errorWords('eqc-bad-receipt'), /eqc-bad-receipt/)
  assert.equal(keptReason('conflict'), 'already reported with different details')
  assert.match(keptReason('eoz-invalid-batch'), /with its batch/)
})

test('time left rounds up to whole minutes', () => {
  assert.equal(timeLeft(1), 'about a minute')
  assert.equal(timeLeft(0), 'about a minute')
  assert.equal(timeLeft(MIN), 'about a minute')
  assert.equal(timeLeft(MIN + 1), 'about 2 minutes')
  assert.equal(timeLeft(25 * MIN), 'about 25 minutes')
})

test('time left past an hour reads in hours and minutes, long and short', () => {
  // The owner's screen: 37,106 left was "about 186 minutes".
  assert.equal(timeLeft(186 * MIN), 'about 3 hours 6 minutes')
  assert.equal(timeLeft(60 * MIN), 'about 1 hour')
  assert.equal(timeLeft(61 * MIN), 'about 1 hour 1 minute')
  assert.equal(shortTimeLeft(186 * MIN), '3h 6m')
  assert.equal(shortTimeLeft(120 * MIN), '2h')
  assert.equal(shortTimeLeft(25 * MIN), '25m')
  assert.equal(shortTimeLeft(1), '1m')
  assert.equal(shortTimeLeft(0), '1m')
})

test('the bar and the title bar show the time main reckoned, whatever the count', () => {
  assert.equal(sendBar(st({ mode: 'background', ready: 37_106, msLeft: 372 * MIN }))?.timeLeft, 'about 6 hours 12 minutes')
  assert.equal(titleChipView(st({ mode: 'background', ready: 37_106, msLeft: 372 * MIN }))?.text, '0% · 6h 12m')
  assert.equal(sendBar(st({ mode: 'background', ready: 5000, msLeft: 49 * 30_500 }))?.timeLeft, 'about 25 minutes', '50 batches, one every 30 s')
  assert.equal(sendBar(st({ mode: 'background', ready: 50, msLeft: null }))?.timeLeft, null, 'no reckoning, no time')
})

test("THE NEXT BATCH MORE THAN A MINUTE OFF (the wiki's hour full, or fewer batches an hour): still sending, not a retry, and the card says when it goes, in words about spacing", () => {
  const at = NOW + 40 * MIN
  const v = progressView(st({ mode: 'background', ready: 5000, delivered: 12_000, nextAttemptAt: at, msLeft: 41 * MIN }), NOW)
  assert.equal(v.tone, 'busy')
  assert.equal(v.headline, 'Sending… 5,000 to go.')
  const when = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  assert.equal(v.detail, `Batches go one at a time, spaced out so the wiki is not overloaded; the next goes at ${when} · 12,000 reports sent so far`)
  assert.ok(!/burst/i.test(v.detail ?? ''))
  const b = sendBar(st({ mode: 'background', ready: 5000, delivered: 12_000, nextAttemptAt: at, msLeft: 41 * MIN }))
  assert.equal(b?.state, 'sending')
  assert.equal(b?.timeLeft, 'about 41 minutes')
  // The next batch of the trickle is under 30 s away: nothing to explain.
  assert.equal(progressView(st({ mode: 'background', ready: 5000, nextAttemptAt: NOW + 30_000 }), NOW).detail, null)
})

test('bar: sent against sent plus left, the count at its end, the time left while sending', () => {
  // The owner's numbers: 1,800 sent, 37,106 left (the batch in flight counted).
  const b = sendBar(st({ mode: 'background', ready: 37_006, inFlight: 100, delivered: 1800, msLeft: 186 * MIN }))
  assert.ok(b)
  assert.equal(b.state, 'sending')
  assert.equal(b.tone, 'busy')
  assert.equal(b.count, '1,800 / 38,906')
  assert.equal(b.percent, '4%')
  assert.equal(b.timeLeft, 'about 3 hours 6 minutes')
  assert.ok(Math.abs(b.fraction - 1800 / 38_906) < 1e-9)
})

test('bar: the other states, and no bar when there is nothing to show', () => {
  assert.equal(sendBar(st({ ready: null })), null)
  assert.equal(sendBar(st({ ready: 0, delivered: 0 })), null)
  const off = sendBar(st({ mode: 'off', ready: 50, delivered: 10 }))
  assert.equal(off?.state, 'idle')
  assert.equal(off?.timeLeft, null)
  assert.equal(sendBar(st({ mode: 'manual', ready: 50 }))?.state, 'idle')
  assert.equal(sendBar(st({ mode: 'manual', sendingNow: true, ready: 50 }))?.state, 'sending')
  const paused = sendBar(st({ mode: 'background', ready: 50, lastError: 'eqc-network', nextAttemptAt: NOW + 60_000, msLeft: 60_000 }))
  assert.equal(paused?.state, 'paused')
  assert.equal(paused?.tone, 'warn')
  assert.equal(paused?.timeLeft, 'about a minute')
  const stopped = sendBar(st({ mode: 'background', ready: 50, stopped: 'Signed out.' }))
  assert.equal(stopped?.state, 'stopped')
  assert.equal(stopped?.timeLeft, null)
  const done = sendBar(st({ mode: 'background', ready: 0, delivered: 40 }))
  assert.equal(done?.state, 'done')
  assert.equal(done?.count, '40 / 40')
  assert.equal(done?.percent, '100%')
})

test('title-bar item: only while loot is going and some is left', () => {
  assert.equal(titleChipView(st({ mode: 'off', ready: 50 })), null)
  assert.equal(titleChipView(st({ mode: 'manual', ready: 50 })), null)
  assert.equal(titleChipView(st({ mode: 'background', ready: 0, delivered: 40 })), null)
  assert.equal(titleChipView(st({ mode: 'background', ready: null })), null)
  const going = titleChipView(st({ mode: 'background', ready: 37_006, inFlight: 100, delivered: 1800, msLeft: 186 * MIN }))
  assert.equal(going?.text, '4% · 3h 6m')
  assert.equal(going?.tone, 'busy')
  assert.match(going?.title ?? '', /1,800 \/ 38,906 sent\. About 3 hours 6 minutes left\./)
  assert.equal(titleChipView(st({ mode: 'manual', sendingNow: true, ready: 150, delivered: 50, msLeft: 2000 }))?.text, '25% · 1m')
  assert.equal(titleChipView(st({ mode: 'background', ready: 50, lastError: 'eqc-network', nextAttemptAt: NOW + 60_000 }))?.text, '0% · retrying')
  const stopped = titleChipView(st({ mode: 'background', ready: 50, stopped: 'Signed out.' }))
  assert.equal(stopped?.text, '0% · stopped')
  assert.equal(stopped?.tone, 'warn')
})

test('ago: seconds read as just now, then minutes, hours, days', () => {
  assert.equal(ago(NOW - 30_000, NOW), 'just now')
  assert.equal(ago(NOW - 60_000, NOW), 'just now')
  assert.equal(ago(NOW - 120_000, NOW), '2 minutes ago')
  assert.equal(ago(NOW - 3 * 3600_000, NOW), '3 hours ago')
  assert.equal(ago(NOW - 72 * 3600_000, NOW), '3 days ago')
})

test('only when I press Send: between runs it says what Send now would send, and never claims to be sending', () => {
  const idle = progressView(st({ mode: 'manual', ready: 40, delivered: 0 }), NOW)
  assert.deepEqual(idle, { tone: 'info', headline: '40 loot reports from your log are ready to send.', detail: 'Press Send now to send them, newest first.' })
  const done = progressView(st({ mode: 'manual', ready: 0, delivered: 12, lastSuccessAt: NOW - 120_000 }), NOW)
  assert.equal(done.headline, 'All sent. New loot and kills wait here until you press Send now.')
  assert.equal(done.detail, '12 reports sent so far · last sent 2 minutes ago')
})

test('only when I press Send: a run in progress reads like sending, and ends on the manual wording', () => {
  assert.equal(progressView(st({ mode: 'manual', sendingNow: true, ready: 150 }), NOW).headline, 'Sending… 150 to go.')
  assert.equal(progressView(st({ mode: 'manual', sendingNow: true, ready: 0 }), NOW).headline, 'All sent. New loot and kills wait here until you press Send now.')
})

// ---- 2026-11-29: kills are sent too; the counts say how many of each ----

test('with kills waiting, the count says loot and kills apart; with none it stays loot reports', () => {
  assert.equal(progressView(st({ ready: 1234, readyKills: 234 }), NOW).headline, '1,234 reports from your log are ready to send: 1,000 loot, 234 kills.')
  assert.equal(progressView(st({ ready: 2, readyKills: 1 }), NOW).headline, '2 reports from your log are ready to send: 1 loot, 1 kill.')
  assert.equal(progressView(st({ ready: 5, readyKills: 0 }), NOW).headline, '5 loot reports from your log are ready to send.')
  assert.equal(progressView(st({ mode: 'manual', ready: 10, readyKills: 4 }), NOW).headline, '10 reports from your log are ready to send: 6 loot, 4 kills.')
})

test('what went says loot and kills apart once a kill has gone', () => {
  const v = progressView(st({ mode: 'background', ready: 0, delivered: 340, deliveredKills: 40, lastSuccessAt: NOW - 10_000 }), NOW)
  assert.equal(v.headline, 'All caught up. New loot and kills are sent within a minute or so.')
  assert.match(v.detail ?? '', /^340 reports sent so far \(300 loot, 40 kills\)/)
  assert.match(progressView(st({ mode: 'background', ready: 0, delivered: 340, lastSuccessAt: NOW - 10_000 }), NOW).detail ?? '', /^340 reports sent so far · /)
})

test('a refused report is named as loot off a corpse or as a kill', () => {
  assert.equal(keptLabel({ item: 'Bone Chips', npc: 'a rat' }), 'Bone Chips from a rat')
  assert.equal(keptLabel({ item: '', npc: 'a gnoll', kill: true }), 'Kill of a gnoll')
})
