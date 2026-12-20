// The read still going (owner, 2026-12-05, after a relaunch left the Quests graph's log ticks blank
// while the engine read his 99 MB log: "there was ZERO indication something was loading still").
// The pure rule (`shared/logReadWords.ts` logReadUnderWay, stillReadingLine), the bar's pick
// (`bannerFor`, its 'reading' kind), the hook the note and the quest overlay call (run for real on
// `hookHost`), the overlay payload's line, and each screen's wiring, read from source.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mountHook } from './hookHost.mjs'
import { useStillReadingOf } from '../src/renderer/src/lib/useTabLine'
import { bannerFor, type EngineLaunchSay } from '../src/shared/engineLaunch'
import {
  LOG_FILL_DEADLINE_MS,
  LOG_READ_INLINE_AFTER_MS,
  LOG_READ_UNDER_WAY,
  LOG_READ_WORDS,
  LOG_STILL_READING,
  logReadUnderWay,
  stillReadingLine,
  type StillReadingClock
} from '../src/shared/logReadWords'
import type { LogReadFacts, LogReadReport, LogReadWait } from '../src/shared/logReadReport'
import { buildQuestOverlayPayload, parseQuestOverlay } from '../src/shared/quests/questOverlay'
import { NOW, error, health, report } from './logReadFactsHarness.mts'
import { READ_REASK_MS } from '../src/shared/readReask'

const ROOT = join(import.meta.dirname, '..')
const LIVE: Partial<LogReadFacts> = { readiness: 'ok', health: health('live'), fold: null }
const FRESH: StillReadingClock = { underWayMs: 0, liveGapMs: 0, carried: false }
const HELD: StillReadingClock = { ...FRESH, underWayMs: LOG_READ_INLINE_AFTER_MS }
const STARTING: EngineLaunchSay = { phase: 'starting', fold: null, fault: null }

/** A report for each wait the read can be under way in, as main composes it. */
const UNDER_WAY: Record<string, LogReadReport> = {
  engineStarting: report({ supervisor: 'starting' }),
  connecting: report({ connection: 'connecting' }),
  reading: report(),
  opening: report({ health: health('attaching', 61_000) }),
  finishing: report({ fold: { offset: 100, logSize: 100, events: 1, pct: 100 }, lastOffset: 100, movedAt: NOW - 120_000 })
}

test('THE READ UNDER WAY: starting, connecting, opening, reading and finishing, and nothing else', () => {
  for (const [wait, r] of Object.entries(UNDER_WAY)) {
    assert.equal(r.wait, wait)
    assert.equal(logReadUnderWay(r), true, wait)
  }
  assert.deepEqual([...LOG_READ_UNDER_WAY].sort(), Object.keys(UNDER_WAY).sort())
  // Landed, failed, no character, no report yet: not a read to announce.
  const stopped = report({ health: health('idle'), error: error('fold') })
  for (const r of [report(LIVE), stopped, report({ logPath: null }), report({ supervisor: 'absent' })]) {
    assert.equal(logReadUnderWay(r), false, r.wait)
  }
  assert.equal(logReadUnderWay(null), false)
})

test('THE APP CLOSING IS NOT A READ: a supervisor the app stopped decides engineStarting, and draws nothing', () => {
  for (const supervisor of ['stopping', 'stopped']) {
    const closing = report({ supervisor })
    assert.equal(closing.wait, 'engineStarting')
    assert.equal(logReadUnderWay(closing), false, supervisor)
  }
})

test('THE BAR: a read under way is drawn from the first seconds, with or without a measurement', () => {
  const reading = UNDER_WAY.reading
  assert.equal(bannerFor(reading, STARTING, false, logReadUnderWay(reading)), 'reading')
  for (const r of Object.values(UNDER_WAY)) assert.notEqual(bannerFor(r, STARTING, false, logReadUnderWay(r)), 'none', r.wait)
  // The landed read draws nothing; a fault is still the card.
  const ok = report(LIVE)
  assert.equal(bannerFor(ok, STARTING, false, logReadUnderWay(ok)), 'none')
  const faulted: EngineLaunchSay = { phase: 'failed', fold: null, fault: { kind: 'exited', attempts: 3, lookedIn: [], detail: null } }
  assert.equal(bannerFor(reading, faulted, false, true), 'card')
})

test('THE NOTE WHILE THE LOG IS READ: after the inline hold, or at once when main shows the status', () => {
  const reading = UNDER_WAY.reading
  assert.equal(stillReadingLine(reading, false, FRESH), null, 'a rebuild of the same log would flash it')
  assert.equal(stillReadingLine(reading, false, HELD), LOG_STILL_READING)
  // A screen that cannot tell (served true) is told too: the log is being read.
  assert.equal(stillReadingLine(reading, true, HELD), LOG_STILL_READING)
  assert.equal(stillReadingLine(report({ waitingSince: 0 }), false, FRESH), LOG_STILL_READING, 'shown status skips the hold')
})

test('THE NOTE ONCE LANDED: while the go-live reads are out, then the plain "no reply yet"', () => {
  const ok = report(LIVE)
  assert.equal(stillReadingLine(ok, true, { ...FRESH, carried: true }), null, 'a served screen draws nothing')
  assert.equal(stillReadingLine(ok, false, FRESH), null)
  assert.equal(stillReadingLine(ok, false, { ...FRESH, carried: true }), LOG_STILL_READING)
  assert.equal(stillReadingLine(ok, false, { ...FRESH, liveGapMs: LOG_READ_INLINE_AFTER_MS }), LOG_STILL_READING)
  // Past main's read deadline, twice, with the one re-ask between, the reads have answered or timed
  // out: never "still reading" for ever.
  assert.equal(stillReadingLine(ok, false, { underWayMs: 0, liveGapMs: LOG_FILL_DEADLINE_MS, carried: true }), LOG_READ_WORDS.ok)
})

test('THE NOTE OUTLASTS THE ONE RE-ASK: a timed-out read, the wait, and the re-ask-s own 10 s', () => {
  const shim = readFileSync(join(ROOT, 'src/main/dataServer/serveShim.ts'), 'utf8')
  const timeout = /const MODULE_TIMEOUT_MS = ([\d_]+)/.exec(shim)?.[1]
  assert.ok(timeout, 'serveShim.ts MODULE_TIMEOUT_MS not found')
  const readMs = Number(timeout.replaceAll('_', ''))
  assert.ok(LOG_FILL_DEADLINE_MS > readMs + READ_REASK_MS + readMs, `${String(LOG_FILL_DEADLINE_MS)} ms is over before the re-ask can answer`)
})

test('THE NOTE NEVER SPEAKS FOR A FAILED READ OR NO CHARACTER: the band under the title bar does', () => {
  const failed: LogReadWait[] = []
  for (const r of [report({ health: health('idle'), error: error('fold') }), report({ logPath: null }), report({ supervisor: 'absent' })]) {
    if (stillReadingLine(r, false, { underWayMs: 60_000, liveGapMs: 60_000, carried: true }) !== null) failed.push(r.wait)
  }
  assert.deepEqual(failed, [])
  assert.equal(stillReadingLine(null, false, HELD), null)
})

test('THE HOOK: the note holds, carries across go-live with no blink, then gives way to the plain line', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let said: LogReadReport | null = UNDER_WAY.reading
  let served = false
  const host = mountHook(() => useStillReadingOf(said, served))
  assert.equal(host.value, null, 'drawn the moment the screen mounted')
  t.mock.timers.tick(LOG_READ_INLINE_AFTER_MS)
  assert.equal(host.render(), LOG_STILL_READING)
  // The read lands; the screen's replies are not in yet. Still the note, at once.
  said = report(LIVE)
  assert.equal(host.render(), LOG_STILL_READING)
  t.mock.timers.tick(LOG_READ_INLINE_AFTER_MS)
  assert.equal(host.render(), LOG_STILL_READING)
  t.mock.timers.tick(LOG_FILL_DEADLINE_MS - LOG_READ_INLINE_AFTER_MS)
  assert.equal(host.render(), LOG_READ_WORDS.ok)
  // The replies come: gone.
  served = true
  assert.equal(host.render(), null)
  host.unmount()
})

test('THE HOOK: a reply in time ends it; a later gap starts from nothing, not carried', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let said: LogReadReport | null = UNDER_WAY.reading
  let served = false
  const host = mountHook(() => useStillReadingOf(said, served))
  t.mock.timers.tick(LOG_READ_INLINE_AFTER_MS)
  assert.equal(host.render(), LOG_STILL_READING)
  said = report(LIVE)
  served = true
  assert.equal(host.render(), null)
  // A module re-read later (a tab mounting over an unread module): no flash before the hold.
  served = false
  assert.equal(host.render(), null)
  t.mock.timers.tick(200)
  assert.equal(host.render(), null)
  served = true
  assert.equal(host.render(), null)
  host.unmount()
})

test('THE HOOK: a quick "not live" blink of a rebuild draws nothing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let said: LogReadReport | null = report(LIVE)
  const host = mountHook(() => useStillReadingOf(said, true))
  said = UNDER_WAY.reading
  t.mock.timers.tick(300)
  assert.equal(host.render(), null)
  said = report(LIVE)
  assert.equal(host.render(), null)
  host.unmount()
})

test('THE QUEST OVERLAY: the main window-s note crosses in the payload, and an empty one is left out', () => {
  const base = { loaded: true, plan: 1, rows: [] }
  const withNote = buildQuestOverlayPayload({ ...base, logNote: LOG_STILL_READING })
  assert.equal(parseQuestOverlay(JSON.stringify(withNote)).logNote, LOG_STILL_READING)
  for (const logNote of [null, '', undefined]) {
    const payload = buildQuestOverlayPayload({ ...base, logNote })
    assert.equal('logNote' in payload, false, String(logNote))
    assert.equal(parseQuestOverlay(JSON.stringify(payload)).logNote, undefined)
  }
})

test('WIRING, from source: each screen hands the note what it knows, and the bar is the shell-s one', () => {
  const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
  const quests = read('src/renderer/src/features/quests/QuestsView.tsx')
  assert.match(quests, /<LogStillReadingNote served=\{evidenceServed\} \/>/)
  assert.match(quests, /const evidenceServed = useQuestEvidenceServed\(\)/)
  const feed = read('src/renderer/src/features/quests/QuestOverlayPublisher.tsx')
  assert.match(feed, /useStillReading\(useQuestEvidenceServed\(\)\)/)
  assert.match(read('src/renderer/src/overlay/QuestOverlay.tsx'), /payload\.logNote/)
  assert.match(read('src/renderer/src/features/factions/FactionsView.tsx'), /<LogStillReadingNote /)
  // The served test reads the RAW snapshots: a coalesced `?? EMPTY` would say served while unread.
  const evidence = read('src/renderer/src/features/quests/useQuestEvidence.ts')
  const served = evidence.slice(evidence.indexOf('export function useQuestEvidenceServed'))
  assert.doesNotMatch(served, /\?\?/)
  assert.match(read('src/renderer/src/components/EngineLaunchBanner.tsx'), /bannerFor\(report, say, readout !== null, logReadUnderWay\(report\)\)/)
  // No "0 of N steps done" over ticks still coming: both counts read the step view's flag. The step view is built in
  // questContexts.tsx (one copy for the Quests tab and the Faction Planner's quest page), from the served flag.
  const contexts = read('src/renderer/src/features/quests/questContexts.tsx')
  assert.match(quests, /useQuestPageContexts\(\{[^}]*evidenceServed \}\)/)
  assert.match(contexts, /const logPending = !evidenceServed/)
  assert.match(contexts, /items, logPending \}/)
  for (const file of ['QuestWhatToDo.tsx', 'QuestPlanParts.tsx']) {
    const src = read(`src/renderer/src/features/quests/${file}`)
    assert.match(src, /useQuestStepView\(\)\.logPending === true/, file)
    assert.match(src, /QUEST_TICKS_PENDING/, file)
  }
})
