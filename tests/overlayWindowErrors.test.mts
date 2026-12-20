// An overlay window's renderer dying or its page failing to load (2026-12-13 app review): before, an overlay
// wired only `preload-error`, so a dead overlay was never logged, never reloaded, stayed "open" in the Overlay
// menu and, unlocked, kept eating clicks over the game. Source pins, as errorCounterHygiene.test.mts pins the
// main window's capture: windows.ts and windowErrors.ts import electron and cannot be loaded under node.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p: string): string => readFileSync(p, 'utf8')

test('every overlay window gets the capture, with its kind and a way to load its page again', () => {
  const windows = read('src/main/windows.ts')
  const create = windows.slice(windows.indexOf('export function createOverlayWindow'), windows.indexOf('export function setOverlayOpen'))
  assert.match(create, /captureOverlayWindowErrors\(w\.webContents, \(\) => overlayWindows\[kind\], kind, \(win\) => loadOverlayPage\(win, kind\)\)/)
  assert.match(create, /\n {2}loadOverlayPage\(w, kind\)/, 'the first load and the retry are one function')
})

test('the overlay capture logs a death, reloads once, then closes; a failed load is retried once', () => {
  const src = read('src/main/windowErrors.ts')
  const overlay = src.slice(src.indexOf('export function captureOverlayWindowErrors'), src.indexOf('interface CaptureHow'))
  assert.match(overlay, /tag: 'overlay', consoleTag: 'overlay:console', kind, load, closeOnSecondGone: true/)
  const body = src.slice(src.indexOf('function captureWindowErrors'))
  assert.match(body, /wc\.on\('render-process-gone'/)
  assert.match(body, /win\.reload\(\)/)
  assert.match(body, /else if \(how\.closeOnSecondGone === true\) \{[\s\S]*?win\.close\(\)/)
  assert.match(body, /wc\.on\('did-fail-load'/)
  assert.match(body, /how\.load\(live\)/)
  assert.match(body, /wc\.on\('preload-error'/)
  // the main window keeps its own tags (the fleet's fingerprints) and still never closes itself
  const main = src.slice(src.indexOf('export function captureMainWindowErrors'), src.indexOf('export function captureOverlayWindowErrors'))
  assert.match(main, /tag: 'main',/)
  assert.doesNotMatch(main, /closeOnSecondGone/)
})
