// dumpAdvice.ts: the archive card's "when were the dumps last written", across a character's alias names.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { dumpAdvice } from '../src/main/logArchive/dumpAdvice'

function game(): { logPath: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'dumpadvice-'))
  mkdirSync(join(root, 'Logs'))
  const logPath = join(root, 'Logs', 'eqlog_Alias_oggok.txt')
  writeFileSync(logPath, 'x')
  return { logPath, root }
}

test('a dump under another name of the alias group is found', () => {
  const { logPath, root } = game()
  writeFileSync(join(root, 'Orig_oggok-Inventory.txt'), 'x')
  writeFileSync(join(root, 'Orig_oggok-WAR-Factions.txt'), 'x')
  const now = Date.now()
  const found = dumpAdvice(logPath, now, ['Orig', 'Alias'])
  assert.notEqual(found.inventoryMs, null)
  assert.notEqual(found.factionsMs, null)
  assert.equal(found.stale, false)
})

test('without the group the original name is not matched; the log own name still is', () => {
  const { logPath, root } = game()
  writeFileSync(join(root, 'Orig_oggok-Inventory.txt'), 'x')
  writeFileSync(join(root, 'Alias_oggok-Factions.txt'), 'x')
  const found = dumpAdvice(logPath, Date.now())
  assert.equal(found.inventoryMs, null)
  assert.notEqual(found.factionsMs, null)
})

test('another server is not matched', () => {
  const { logPath, root } = game()
  writeFileSync(join(root, 'Orig_other-Inventory.txt'), 'x')
  assert.equal(dumpAdvice(logPath, Date.now(), ['Orig', 'Alias']).inventoryMs, null)
})
