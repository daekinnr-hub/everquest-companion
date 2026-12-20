/**
 * petsSwitchProbe.mts — A DIAGNOSTIC PROBE, NOT A SPEC (owner, 2026-12-06: "The pet den tab is
 * RIDICULOUSLY slow switching between tabs"). It asserts nothing; it times the Pet Den's section
 * switches (Gear, Best in slot, Pet facts, Exaltations) in the hidden e2e app on an isolated profile and prints
 * the milliseconds. No `.e2e.` in the name, so `run-all.mts` never sweeps it.
 *
 *   node --import tsx tests/e2e/petsSwitchProbe.mts
 *   EQ_PROBE_INVENTORY=<a copy of a real Inventory.txt> node --import tsx tests/e2e/petsSwitchProbe.mts
 *
 * EQ_PROBE_INVENTORY stages that export in place of the fixture's (it is copied, never written back),
 * so the storage, the plan and the wishlist are a real player's size. The pet check appended to the
 * log is the owner's five items of 2026-12-06.
 *
 * Per switch, inside the page so no Playwright round trip is counted:
 *   - click: the click's own task (the section's render and commit run inside it);
 *   - paint: click to the second animation frame after the new section is shown;
 *   - busy: the long tasks (50 ms and over) that start within 3 s of the click, effects and
 *     lookups included.
 *   - script, layout, style: the renderer's own ScriptDuration, LayoutDuration and RecalcStyleDuration
 *     over the switch and its 3 s tail (CDP `Performance.getMetrics`), to say where the time went.
 * The warmup round's line is each section's FIRST opening (Best in slot searches the item data then).
 * Each switch runs ROUNDS times after a warmup round; the median is printed per target section.
 */
import { copyFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import type { CDPSession, Page } from 'playwright-core'
import { buildEngineIfStale, buildIfStale } from './build.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'
import { waitHydrated } from './appHarness.mjs'

const NAV = '[data-testid="nav-pets"]'
const ROUNDS = Number(process.env.EQ_PROBE_ROUNDS ?? 5)
const SECTIONS = [
  ['bis', '[data-testid="pets-bis"] [data-testid="bis-cell"]'],
  ['facts', '[data-testid="pets-facts-section"]'],
  ['exalt', '[data-testid="pets-exaltations"]'],
  ['gear', '[data-testid="pets-best"]']
] as const

interface Switch {
  click: number
  paint: number
  busy: number
  script: number
  layout: number
  style: number
}

/** The renderer's cumulative script, layout and style seconds. */
async function metrics(cdp: CDPSession): Promise<Record<string, number>> {
  const { metrics: m } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] }
  return Object.fromEntries(m.filter((x) => /^(ScriptDuration|LayoutDuration|RecalcStyleDuration)$/.test(x.name)).map((x) => [x.name, x.value]))
}

/** One switch, timed in the page, with the renderer's metrics around it. */
async function timeSwitch(p: Page, cdp: CDPSession, tab: string, root: string): Promise<Switch> {
  const before = await metrics(cdp)
  const timed = await p.evaluate(
    async ({ tab, root }) => {
      const long: { start: number; duration: number }[] = []
      const obs = new PerformanceObserver((l) => {
        for (const e of l.getEntries()) long.push({ start: e.startTime, duration: e.duration })
      })
      obs.observe({ type: 'longtask', buffered: false })
      const el = document.querySelector<HTMLElement>(`[data-testid="pets-section-${tab}"]`)
      const t0 = performance.now()
      el?.click()
      const t1 = performance.now()
      // Shown, not just present: a section kept mounted while hidden is in the DOM all along. (No named
      // function in here: tsx would wrap it in a `__name` helper the page does not have.)
      while ((document.querySelector(root)?.getClientRects().length ?? 0) === 0 && performance.now() - t0 < 30_000) await new Promise((r) => setTimeout(r, 5))
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const t2 = performance.now()
      await new Promise((r) => setTimeout(r, 3_000))
      obs.disconnect()
      const busy = long.filter((e) => e.start >= t0 - 1).reduce((n, e) => n + e.duration, 0)
      return { click: t1 - t0, paint: t2 - t0, busy }
    },
    { tab, root }
  )
  const after = await metrics(cdp)
  const d = (k: string): number => ((after[k] ?? 0) - (before[k] ?? 0)) * 1000
  return { ...timed, script: d('ScriptDuration'), layout: d('LayoutDuration'), style: d('RecalcStyleDuration') }
}

/** One round: each section once, in order; round 0 is the warmup and is not kept. */
async function timeRound(page: Page, cdp: CDPSession, round: number, out: Record<string, Switch[]>): Promise<void> {
  for (const [tab, root] of SECTIONS) {
    const s = await timeSwitch(page, cdp, tab, root)
    if (round > 0) out[tab].push(s)
    console.log(`probe: round ${String(round)}${round === 0 ? ' (warmup)' : ''} -> ${tab}: ${line(s)}`)
  }
}

const line = (s: Switch): string =>
  `click ${s.click.toFixed(0)} ms, paint ${s.paint.toFixed(0)} ms, long tasks ${s.busy.toFixed(0)} ms (script ${s.script.toFixed(0)}, layout ${s.layout.toFixed(0)}, style ${s.style.toFixed(0)})`

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN

async function main(): Promise<void> {
  buildIfStale()
  buildEngineIfStale()
  const log = stageFixture('e2e-copy.log', { inventory: 'Primitive_freeport-Inventory.txt' })
  const real = process.env.EQ_PROBE_INVENTORY
  if (real !== undefined && real !== '') {
    const at = join(log.installDir, 'Primitive_freeport-Inventory.txt')
    copyFileSync(real, at)
    const now = new Date()
    utimesSync(at, now, now)
  }
  const launched = await launchOnFixture(log, { inventory: 'Primitive_freeport-Inventory.txt' })
  try {
    const page = await mainWindow(launched.app)
    await waitHydrated(page)
    await page.waitForSelector(NAV, { timeout: 60_000 })
    await page.click(NAV, { timeout: 15_000 })
    await page.waitForSelector('[data-testid="pets-view"]', { timeout: 30_000 })
    const at = new Date()
    log.appendAt(new Date(at.getTime() - 4_000), 'You begin casting Frenzied Spirit X.')
    log.appendAt(new Date(at.getTime() - 2_000), "Zenektik says, 'My leader is Primitive.'")
    log.appendAt(at, 'Your pet has the following items equipped:', 'Shoulders: Sode of Empowerment +6', "Back: Brewer's Mesh Cloak +7", 'Primary: Fangol +10', 'Chest: Red Dragonscale Armor +6', 'Waist: Belt of the Four Winds +10')
    await page.waitForSelector('[data-testid="pets-worn-row"]', { timeout: 30_000 })
    await page.waitForSelector('[data-testid="pets-storage-row"]', { timeout: 30_000 })
    await page.evaluate(() => new Promise((r) => setTimeout(r, 3_000)))
    const rows = await page.$$eval('[data-testid="pets-storage-row"]', (els) => els.length)
    console.log(`probe: storage rows ${String(rows)}, inventory ${real ? 'EQ_PROBE_INVENTORY' : 'fixture'}`)
    const out: Record<string, Switch[]> = { bis: [], facts: [], exalt: [], gear: [] }
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    for (let round = 0; round <= ROUNDS; round++) await timeRound(page, cdp, round, out)
    for (const [tab] of SECTIONS) {
      const xs = out[tab]
      const m = (k: keyof Switch): number => median(xs.map((s) => s[k]))
      console.log(`probe: MEDIAN -> ${tab}: ${line({ click: m('click'), paint: m('paint'), busy: m('busy'), script: m('script'), layout: m('layout'), style: m('style') })}`)
    }
  } finally {
    await launched.close()
    await log.dispose()
  }
}

void main()
