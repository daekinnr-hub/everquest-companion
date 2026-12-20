// The Buffs/Debuffs and Event log overlays empty on a switch to another log (2026-12-13 app review): their
// hand-rolled hooks kept the previous character's rows until the new world answered, and for good when the log
// folder went away. The rule is overlay/logSwitch.ts, driven here; the two hooks' use of it is read from source
// (their modules draw MUI and read window.eqOverlay).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { logBaseName, logSwitch } from '../src/renderer/src/overlay/logSwitch'

const A = { logPath: 'C:\\EQ\\Logs\\eqlog_Drywrought_oggok.txt' }
const B = { logPath: 'C:\\EQ\\Logs\\eqlog_Malkil_oggok.txt' }

test('another log, or none, is a switch; the same log rebuilt is not', () => {
  const s = logSwitch()
  assert.equal(s.switched(A), false, 'the first frame of a window never told the log cannot be a switch')
  assert.equal(s.switched(A), false, 'a rebuild of the same log keeps its rows')
  assert.equal(s.switched(B), true)
  assert.equal(s.switched(null), true, 'the log folder went away: nothing will answer, the rows must go now')
  assert.equal(s.switched(null), false)
  assert.equal(s.switched(A), true)
})

test('the report seeds the held log, so the first frame can be told from a switch, and never overrides a frame', () => {
  const seeded = logSwitch()
  seeded.seed(logBaseName(A.logPath))
  assert.equal(seeded.switched(B), true)
  const late = logSwitch()
  assert.equal(late.switched(A), false)
  late.seed('eqlog_Other_oggok.txt')
  assert.equal(late.switched(A), false, 'a late report must not replace what a frame already said')
})

test('WIRING: both hand-rolled hooks drop their rows on a switch, before asking again', () => {
  const buffs = readFileSync('src/renderer/src/overlay/BuffsOverlay.tsx', 'utf8')
  assert.match(buffs, /if \(log\.switched\(c\)\) \{\s*seqRef\.current = -1\s*setState\(emptyRef\.current\)\s*setHydrations\(\(n\) => n \+ 1\)/)
  assert.match(buffs, /log\.seed\(report\.logFile\)/)
  const feed = readFileSync('src/renderer/src/overlay/EventLogOverlay.tsx', 'utf8')
  assert.match(feed, /if \(log\.switched\(c\)\) \{\s*seqRef\.current = -1\s*setRows\(\[\]\)/)
  assert.match(feed, /log\.seed\(report\.logFile\)/)
})
