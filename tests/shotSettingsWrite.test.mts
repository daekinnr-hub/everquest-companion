// shot-settings.json (the remembered picture folders, main/ipc/shotPicture.ts) is written whole or not at all:
// temp file, flush, rename through the repo's durable writer (telemetry/durableWrite.ts), so a kill or a power
// loss mid-write keeps the old folders (2026-12-13 app review). Source pin: shotPicture imports electron and
// cannot be loaded under node; the writer itself is driven in telemetryRingDurability.test.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the picture settings go through the durable writer, never a plain writeFileSync', () => {
  const src = readFileSync('src/main/ipc/shotPicture.ts', 'utf8')
  const body = src.slice(src.indexOf('function setSettings'), src.indexOf('/** A folder from the settings'))
  assert.match(body, /writeFileDurable\(app\.getPath\('userData'\), SETTINGS\(\),/)
  assert.doesNotMatch(src, /writeFileSync\(/)
})
