// Raid Targets: an era step unticked in Preferences > Expansions hides that era's panel (owner, 2026-12-11).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erasInPlay, ERA_PANEL_ORDER } from '../src/renderer/src/features/bosses/raidEras.ts'

test('every era in play: both panels, newest first', () => {
  assert.deepEqual(erasInPlay(() => true), ['kunark', 'classic'])
  assert.deepEqual(erasInPlay(() => true), [...ERA_PANEL_ORDER])
})

test('Rulers of Kunark unticked: only Classic', () => {
  assert.deepEqual(erasInPlay((id) => id !== 'kunark'), ['classic'])
})
