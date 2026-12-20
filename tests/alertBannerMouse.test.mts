// The alert banner is click-through except over its x button (owner, 2026-12-10).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bannerMouseState } from '../src/renderer/src/overlay/cardQueue'
import { DEFAULT_ALERT_BANNER_CONFIG, normalizeAlertBannerConfig } from '../src/shared/alertBanner'

test('before the config arrives the strip passes everything through and is idle', () => {
  assert.deepEqual(bannerMouseState(false, true, true, true), { ignore: true, idle: true })
})

test('unlocked (being moved) keeps the mouse', () => {
  assert.deepEqual(bannerMouseState(true, false, false, false), { ignore: false, idle: false })
})

test('locked and empty: click-through and idle', () => {
  assert.deepEqual(bannerMouseState(true, true, false, false), { ignore: true, idle: true })
  // A stale hover with nothing on screen still captures nothing.
  assert.deepEqual(bannerMouseState(true, true, false, true), { ignore: true, idle: true })
})

test('locked with a line: click-through, not idle, until the pointer is on the x column', () => {
  assert.deepEqual(bannerMouseState(true, true, true, false), { ignore: true, idle: false })
  assert.deepEqual(bannerMouseState(true, true, true, true), { ignore: false, idle: false })
})

test('the default hold is two seconds, and a stored choice is kept', () => {
  assert.equal(DEFAULT_ALERT_BANNER_CONFIG.holdMs, 2000)
  assert.equal(normalizeAlertBannerConfig({}).holdMs, 2000)
  assert.equal(normalizeAlertBannerConfig({ holdMs: 6000 }).holdMs, 6000)
})
