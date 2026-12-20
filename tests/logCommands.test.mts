// The Exports menu's second group (owner, 2026-12-07: "what about /alt list and /pet inventory check and any others we
// use?"): the commands the app reads from the log, and when it last saw each answer. shared/outputs/logCommands.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { friendsListingAt, LOG_COMMANDS, logCommandAge, newestSelfWhoAt } from '../src/shared/outputs/logCommands'

const age = (ms: number): string => `at ${String(ms)}`

test('the rows: /alt list and /pet inventory check first, each with one clause of what it feeds', () => {
  assert.deepEqual(
    LOG_COMMANDS.map((c) => c.command),
    ['/alt list', '/pet inventory check', '/who', '/friends', '/pet who leader']
  )
  assert.equal(LOG_COMMANDS[0].why, 'So the AA tab knows every AA you own.')
  assert.equal(LOG_COMMANDS[1].why, "So the Pets tab knows your pets' gear.")
  for (const c of LOG_COMMANDS) assert.match(c.why, /^So the .+\.$/)
})

test('the age: a time worded, "not seen yet" before the first answer, nothing when no time is kept', () => {
  assert.equal(logCommandAge(5000, age), 'at 5000')
  assert.equal(logCommandAge(null, age), 'not seen yet')
  assert.equal(logCommandAge(undefined, age), '')
})

test('/who: the stated level when your row is its source, else the newest interval a row opened, else none', () => {
  const whoCut = { startReason: 'who' as const, startHi: 300 }
  const dingCut = { startReason: 'levelDrop' as const, startHi: 900 }
  assert.equal(newestSelfWhoAt({ level: 50, ts: 500, source: 'who' }, [whoCut, dingCut]), 500)
  assert.equal(newestSelfWhoAt({ level: 50, ts: 800, source: 'ding' }, [whoCut, dingCut]), 300)
  assert.equal(newestSelfWhoAt({ level: 50, ts: 200, source: 'who' }, [whoCut]), 300)
  assert.equal(newestSelfWhoAt({ level: 50, ts: 800, source: 'ding' }, [dingCut]), undefined)
  assert.equal(newestSelfWhoAt(undefined, []), undefined)
})

test('/friends: the last listing when it was a /friends one; none yet; unknown behind a /who', () => {
  assert.equal(friendsListingAt({ at: 42, names: ['Grynn'], source: 'friends' }), 42)
  assert.equal(friendsListingAt(null), null)
  assert.equal(friendsListingAt({ at: 42, names: [], source: 'who' }), undefined)
})
