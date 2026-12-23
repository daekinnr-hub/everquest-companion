// THE "Split pets" TOGGLE on the damage overlay and the Combat tab meter (owner, 2026-12-14:
// "automatically roll all pets owned by a player up into 1, with an option/button/toggle to split
// pets to separate lines"; requirements/meter-pet-split.md).
//
// Two halves, as tests/dpsModeSwitch.test.mts does for the DPS mode:
//   * THE PATH, run for real: `usePetSplit` mounted in hookHost over a stand-in `window` and
//     `localStorage`. A press writes the one pet layout key every meter reads (merged is `nested`,
//     split the layout last shown, "With its owner" the first time), and the layout reader beside it
//     follows at once; another window's write reaches it through the `storage` event.
//   * THE WIRING, from source: both toggles go through that hook, the overlay's has no hover text
//     (JOS-358), and the Combat tab's is on the Outgoing list only.
//
// It installs `window` and `localStorage` on globalThis, so the unit runner runs it alone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mountHook } from './hookHost.mjs'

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

const { usePetLayout, usePetSplit } = await import('../src/renderer/src/features/combat/useCombatPrefs')
const { PET_LAYOUT_KEY, PET_SPLIT_LAYOUT_KEY } = await import('../src/renderer/src/features/combat/combatPrefs')

test('a press splits and merges through the one layout key, and the split layout is remembered', () => {
  g.localStorage.removeItem(PET_LAYOUT_KEY)
  g.localStorage.removeItem(PET_SPLIT_LAYOUT_KEY)
  const toggle = mountHook(() => usePetSplit())
  const meter = mountHook(() => usePetLayout())
  assert.equal(toggle.value[0], true, 'Krieg opens with each pet below its owner')
  assert.equal(meter.value[0], 'grouped')
  toggle.act(() => toggle.value[1]())
  assert.equal(toggle.value[0], false)
  assert.equal(meter.render()[0], 'nested')

  toggle.act(() => toggle.value[1]())
  assert.equal(g.localStorage.getItem(PET_LAYOUT_KEY), 'grouped', 'split the first time: With its owner')
  assert.equal(toggle.value[0], true)
  assert.equal(meter.render()[0], 'grouped', 'the meter beside it follows the press')

  toggle.act(() => toggle.value[1]())
  assert.equal(g.localStorage.getItem(PET_LAYOUT_KEY), 'nested')
  assert.equal(toggle.value[0], false)

  // Its own bar chosen in Preferences, then merged and split again from a meter: Its own bar comes back.
  meter.act(() => meter.value[1]('separate'))
  assert.equal(toggle.render()[0], true, 'Its own bar is split too')
  toggle.act(() => toggle.value[1]())
  assert.equal(g.localStorage.getItem(PET_LAYOUT_KEY), 'nested')
  assert.equal(g.localStorage.getItem(PET_SPLIT_LAYOUT_KEY), 'separate')
  toggle.act(() => toggle.value[1]())
  assert.equal(g.localStorage.getItem(PET_LAYOUT_KEY), 'separate')

  // Another window (an overlay, Preferences) writes the layout; this one follows.
  g.localStorage.setItem(PET_LAYOUT_KEY, 'nested')
  g.window.dispatchEvent(new Event('storage'))
  assert.equal(toggle.render()[0], false)

  toggle.unmount()
  meter.unmount()
})

const read = (rel: string): string => readFileSync(new URL(`../src/renderer/src/${rel}`, import.meta.url), 'utf8')

test('WIRING: both toggles write through usePetSplit; the overlay\'s carries no hover text; the tab\'s is on Outgoing only', () => {
  for (const rel of ['overlay/meterDpsTools.tsx', 'features/combat/PetSplitToggle.tsx']) {
    const src = read(rel)
    assert.match(src, /usePetSplit\(\)/, rel)
    assert.doesNotMatch(src, /localStorage\.(setItem|removeItem)/, `${rel} writes only through the hook`)
  }
  const overlay = read('overlay/meterDpsTools.tsx')
  assert.match(overlay, /testid="overlay-pet-split"/)
  assert.doesNotMatch(overlay, /\btitle=/, 'no hover text on an overlay (JOS-358)')
  assert.match(read('features/combat/SegmentHeader.tsx'), /mode === 'out' && <PetSplitToggle \/>/)
})
