// Aliases slice B (Rulers of Kunark, 2026-12-08): the name in play is followed silently and never
// offered on the "another character" card (log/aliasFollow.ts), and a character whose logs the
// engine folds as one is never captured off the running engine as one log's archive (capture.ts);
// each of its logs is archived alone instead (aliasArchive.ts, tests/logArchiveAliases.test.mts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALIAS_QUIET_MS, AliasFollower, isGroupSibling } from '../src/main/log/aliasFollow'
import { parseLogName } from '../src/main/log/characterLogs'
import { MERGED_LOGS_NOT_ARCHIVED, rotateBlockers, type PreflightInput } from '../src/shared/logArchive/preflight'
import { captureSegment, type CaptureDeps } from '../src/main/logArchive/capture'

const DRY = 'C:/EQ/Logs/eqlog_Drywrought_oggok.txt'
const KAL = 'C:/EQ/Logs/eqlog_Kaltinril_oggok.txt'
const attachedDry = { name: 'Drywrought', server: 'oggok', logPath: DRY, primary: 'Drywrought', aliases: ['Drywrought', 'Kaltinril'] }

test('alias follow: a name of the group is a sibling; another server, another name or the log itself is not', () => {
  assert.equal(isGroupSibling(attachedDry, KAL, parseLogName), true)
  assert.equal(isGroupSibling(attachedDry, 'C:/EQ/Logs/EQLOG_kaltinril_OGGOK.txt', parseLogName), true)
  assert.equal(isGroupSibling(attachedDry, 'C:/EQ/Logs/eqlog_Kaltinril_freeport.txt', parseLogName), false)
  assert.equal(isGroupSibling(attachedDry, 'C:/EQ/Logs/eqlog_Malkil_oggok.txt', parseLogName), false)
  assert.equal(isGroupSibling(attachedDry, DRY, parseLogName), false)
  assert.equal(isGroupSibling({ server: 'oggok', logPath: DRY }, KAL, parseLogName), false, 'a character with one name has no siblings')
})

test('alias follow: the name in play is followed once the attached log is quiet and the sibling grew', () => {
  const f = new AliasFollower()
  const t0 = 1_000_000
  // The attached log is still writing: nothing, and no baseline is kept.
  assert.equal(f.observe({ now: t0, activeLogPath: DRY, lastLineAt: t0 - 1000, logs: [{ path: KAL, size: 100 }] }), null)
  // Quiet, first look: a baseline only (growth must be seen by two polls).
  const quiet = t0 + ALIAS_QUIET_MS
  assert.equal(f.observe({ now: quiet, activeLogPath: DRY, lastLineAt: t0, logs: [{ path: KAL, size: 500 }] }), null)
  // No growth: nothing.
  assert.equal(f.observe({ now: quiet + 2000, activeLogPath: DRY, lastLineAt: t0, logs: [{ path: KAL, size: 500 }] }), null)
  // Growth: follow it.
  assert.equal(f.observe({ now: quiet + 4000, activeLogPath: DRY, lastLineAt: t0, logs: [{ path: KAL, size: 900 }] }), KAL)
})

test('alias follow: switching back and forth all evening is followed every time (no once-per-session memory)', () => {
  const f = new AliasFollower()
  let now = 5_000_000
  const follow = (active: string, other: string, lastLineAt: number): string | null => {
    now += ALIAS_QUIET_MS
    f.observe({ now, activeLogPath: active, lastLineAt, logs: [{ path: other, size: now }] })
    now += 2000
    return f.observe({ now, activeLogPath: active, lastLineAt, logs: [{ path: other, size: now }] })
  }
  assert.equal(follow(DRY, KAL, now), KAL)
  assert.equal(follow(KAL, DRY, now), DRY)
  assert.equal(follow(DRY, KAL, now), KAL)
})

test('archive: a character whose logs are folded as one has no blocker of its own (each log is archived alone)', () => {
  // Aliases archive, 2026-12-08: the card's "several names" blocker is gone; aliasArchive.ts archives each name's log
  // on its own (tests/logArchiveAliases.test.mts).
  const clear: PreflightInput = { on: true, hasLog: true, engineLive: true, sameDrive: true, freeBytes: null, logBytes: 1, interrupted: false, busy: false }
  assert.deepEqual(rotateBlockers(clear), [])
  assert.equal(rotateBlockers(clear).includes(MERGED_LOGS_NOT_ARCHIVED), false)
})

test('archive: the capture of the RUNNING engine still refuses a merged character before it reads anything', async () => {
  let asked = 0
  const deps = {
    on: () => true,
    refused: () => MERGED_LOGS_NOT_ARCHIVED,
    attached: () => ({ character: 'drywrought_oggok', logPath: KAL }),
    health: () => {
      asked++
      return Promise.reject(new Error('never asked'))
    }
  } as unknown as CaptureDeps
  const r = await captureSegment(deps)
  assert.equal(r.ok, false)
  assert.equal(asked, 0, 'the engine is not even asked')
  if (!r.ok) assert.match(r.reason, /several names/)
})
