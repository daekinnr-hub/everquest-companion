import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyBuffAllowPatch,
  normalizeBuffAllowPrefs,
  sameBuffAllowPrefs
} from '../src/shared/buffAllow'

test('overlay options default off and accept only explicit booleans', () => {
  const defaults = { optIn: false, lines: {} }
  for (const raw of [undefined, {}, { showMissing: false, selfOnly: false }, { showMissing: 'true', selfOnly: 1 }]) {
    assert.deepEqual(normalizeBuffAllowPrefs(raw), defaults)
  }
  assert.deepEqual(normalizeBuffAllowPrefs({ showMissing: true, selfOnly: true }), {
    ...defaults, showMissing: true, selfOnly: true
  })
})

test('overlay patches preserve unrelated preferences and survive opt-in changes', () => {
  const initial = normalizeBuffAllowPrefs({ optIn: true, lines: { valor: true, haste: false } })
  const missing = applyBuffAllowPatch(initial, { showMissing: true })
  const both = applyBuffAllowPatch(missing, { selfOnly: true })
  assert.deepEqual(both, { ...initial, showMissing: true, selfOnly: true })
  const off = applyBuffAllowPatch(both, { optIn: false })
  assert.deepEqual(applyBuffAllowPatch(off, { optIn: true }), both)
  assert.deepEqual(applyBuffAllowPatch(both, { showMissing: false }), { ...initial, selfOnly: true })
  assert.deepEqual(applyBuffAllowPatch(both, { selfOnly: false }), { ...initial, showMissing: true })
  assert.deepEqual(applyBuffAllowPatch(both, { showMissing: null, selfOnly: 'false' }), both)
})

test('preference equality detects overlay changes and treats absent options as off', () => {
  const defaults = normalizeBuffAllowPrefs({})
  assert.equal(sameBuffAllowPrefs(defaults, { ...defaults, showMissing: false, selfOnly: false }), true)
  assert.equal(sameBuffAllowPrefs(defaults, { ...defaults, showMissing: true }), false)
  assert.equal(sameBuffAllowPrefs(defaults, { ...defaults, selfOnly: true }), false)
  const both = applyBuffAllowPatch(defaults, { showMissing: true, selfOnly: true })
  assert.equal(sameBuffAllowPrefs(both, normalizeBuffAllowPrefs(both)), true)
})
