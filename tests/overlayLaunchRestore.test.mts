// The launch restore tells the main window which overlays it opened (2026-12-13 app review). The window's one
// getOverlayState read is answered at its mount, before the deferred restore creates any overlay, so the
// restore must push onOverlayState as the Overlay menu's own door (setOverlayOpen) does. Source pin: index.ts
// is main's entry and cannot be loaded under node.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the restore opens each saved overlay through setOverlayOpen, which pushes the new state', () => {
  const index = readFileSync('src/main/index.ts', 'utf8')
  assert.match(index, /afterMainWindowDrawn\(\(\) => \{\s*for \(const kind of OVERLAY_KINDS\) \{\s*if \(getOverlayConfig\(kind\)\.open\) setOverlayOpen\(kind, true\)/)
  assert.doesNotMatch(index, /createOverlayWindow\(/, 'a bare create pushes nothing to the main window')
  const windows = readFileSync('src/main/windows.ts', 'utf8')
  const door = windows.slice(windows.indexOf('export function setOverlayOpen'), windows.indexOf('export function overlayStateMap'))
  assert.match(door, /sendToMain\(IPC\.onOverlayState, \{ kind, open: isOpen \}\)/)
})
