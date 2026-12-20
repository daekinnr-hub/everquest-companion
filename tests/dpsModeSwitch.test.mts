// THE DPS MODE BUTTONS: Fight | Active | Both on the damage overlay and the Combat tab, one setting
// everywhere (owner, 2026-12-13: "WHERE do i change it, i don't see, i expected buttons like on our
// other overlays like the quest overlay"; requirements/meter-dps-clock.md).
//
// Two halves:
//   * THE PATH, run for real: `useDpsMode` (the hook every button and every meter goes through)
//     mounted in hookHost over a stand-in `window` and `localStorage`. A press updates every reader
//     in its own window at once, and a write from ANOTHER window reaches them through the DOM's
//     `storage` event, which is how the overlay, the Combat tab, the Overview card and Preferences
//     follow one another without a restart.
//   * THE WIRING, from source: each place that chooses the mode writes through that hook and the
//     shared words; the overlay draws its switch only while unlocked (the Quests overlay's rule) and
//     the window has room for it, and names the mode on the crumb whenever the switch is not
//     drawn; the Combat tab's switch is on damage only.
//
// It installs `window` and `localStorage` on globalThis, so the unit runner runs it alone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mountHook } from './hookHost.mjs'

/** One origin's localStorage, shared by every "window" of the app. */
class MemoryStorage {
  private m = new Map<string, string>()
  getItem(k: string): string | null {
    return this.m.has(k) ? (this.m.get(k) as string) : null
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v))
  }
  removeItem(k: string): void {
    this.m.delete(k)
  }
}

const g = globalThis as unknown as { window: EventTarget; localStorage: MemoryStorage }
g.window = new EventTarget()
g.localStorage = new MemoryStorage()

const { useDpsMode } = await import('../src/renderer/src/features/combat/useCombatPrefs')
const { DPS_MODE_KEY } = await import('../src/renderer/src/features/combat/combatPrefs')
const { DPS_MODES, DPS_MODE_LABEL, DPS_MODE_HINT } = await import('../src/shared/meterDpsMode')

test('a press updates every reader in the window, and a write from another window reaches them all', () => {
  g.localStorage.removeItem(DPS_MODE_KEY)
  const button = mountHook(() => useDpsMode())
  const meter = mountHook(() => useDpsMode())
  assert.equal(button.value[0], 'fight', 'absent is Fight')

  // A click on a button in this window: the store, the button and the meter beside it.
  button.act(() => button.value[1]('active'))
  assert.equal(g.localStorage.getItem(DPS_MODE_KEY), 'active')
  assert.equal(button.value[0], 'active')
  assert.equal(meter.render()[0], 'active', 'a meter in the same window follows the press')

  // Another window (the overlay, Preferences) writes the same key; the browser hands this window a
  // `storage` event, never the writer itself.
  g.localStorage.setItem(DPS_MODE_KEY, 'both')
  g.window.dispatchEvent(new Event('storage'))
  assert.equal(button.render()[0], 'both')
  assert.equal(meter.render()[0], 'both', 'every reader here follows a write made elsewhere')

  button.unmount()
  meter.unmount()
})

test('the buttons say Fight, Active, Both, once for every surface', () => {
  assert.deepEqual(DPS_MODES.map((m) => DPS_MODE_LABEL[m]), ['Fight', 'Active', 'Both'])
  for (const m of DPS_MODES) assert.ok(DPS_MODE_HINT[m].length > 20, m)
})

const read = (rel: string): string => readFileSync(new URL(`../src/renderer/src/${rel}`, import.meta.url), 'utf8')

test('WIRING: every place that picks the mode writes through useDpsMode with the shared words', () => {
  for (const rel of ['overlay/meterDpsTools.tsx', 'features/combat/DpsModeSwitch.tsx', 'features/preferences/CombatSection.tsx']) {
    const src = read(rel)
    assert.match(src, /useDpsMode\(\)/, rel)
    assert.match(src, /DPS_MODE_LABEL\[m\]/, rel)
    assert.doesNotMatch(src, /localStorage\.(setItem|removeItem)/, `${rel} writes only through the hook`)
  }
  // The overlay's switch is the Quests overlay's own row (one look), not a copy.
  assert.match(read('overlay/meterDpsTools.tsx'), /from '\.\/OverlaySegments'/)
  assert.match(read('overlay/QuestOverlay.tsx'), /from '\.\/OverlaySegments'/)
})

test('WIRING: the overlay offers the switch only while it takes clicks and has room, and names the mode when it cannot', () => {
  const meter = read('overlay/OverlayMeter.tsx')
  // room: at the 140x90 floor the row would push A− / A+ off the window (overlayMinSizeSteps.mts)
  assert.match(meter, /const toolsRoom = useToolsRowRoom\(shell, !locked\)/)
  assert.match(meter, /const dpsTools = !locked && toolsRoom/)
  assert.match(meter, /\{dpsTools && <MeterDpsTools noDrag=\{noDrag\} \/>\}/)
  assert.match(meter, /modeTag=\{!dpsTools\}/)
  const bars = read('overlay/meterBars.tsx')
  assert.match(bars, /return show \? DPS_ROWS_TAG\[dpsMode\] : null/)
  assert.match(bars, /const tag = crumbModeTag\(modeTag, dpsMode\)/)
})

test('WIRING: the Combat tab switch sits on the lens line in dash view, damage only', () => {
  assert.match(read('features/combat/CombatHeader.tsx'), /p\.view === 'dash' && p\.mode !== 'heal' && <DpsModeSwitch \/>/)
  assert.match(read('features/combat/DpsModeSwitch.tsx'), /segmented\('text'\)/)
})
