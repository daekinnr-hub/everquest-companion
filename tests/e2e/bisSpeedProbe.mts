/**
 * bisSpeedProbe.mts — A DIAGNOSTIC PROBE, NOT A SPEC (owner, 2026-12-15: "best in slot page loads REALLY slow"). It
 * asserts nothing: it opens Gear > Best in slot in the hidden e2e app (a RELEASE build, out-e2e/) on a COPY of a real
 * player's exports with bisPageProbe.mts's loadout (WAR/MNK/SHM at +11, level 55, Obtainable +5, My buffs), then
 * switches to the Wish list and back RUNS times and prints, per visit: the click to the first card in the DOM, the main
 * thread's long tasks (50 ms and over) in the SETTLE window after the click (their sum, count, and where the last one
 * ends: when the page stopped working), and the release build's `[bis] sheet` lines when the tree under test has them.
 * EQ_PROBE_PROFILE=<file.cpuprofile> also writes a renderer CPU profile of the last visit (symbolicate with the bundle's
 * maps: scripts/symbolicate.mts); EQ_PROBE_PROFILE_FIRST=<file> the same of the first open. EQ_PROBE_IDLE=<ms> then
 * leaves the window on the Overview and sums the long tasks over that long with nothing moving. No `.e2e.` in the name, so `run-all.mts` never sweeps it.
 *
 *   EQ_PROBE_SRC=<folder> [EQ_PROBE_RUNS=5] [EQ_PROBE_SETTLE=6000] node --import tsx tests/e2e/bisSpeedProbe.mts
 *
 * <folder> is bisPageProbe.mts's: copies of one character's log slice and exports, staged into a temp install.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale } from './build.mjs'
import { launchApp, mainWindow, makeUserData, removeUserData } from './appWindow.mjs'

const SRC = process.env.EQ_PROBE_SRC ?? ''
const RUNS = Number(process.env.EQ_PROBE_RUNS ?? 5)
const SETTLE = Number(process.env.EQ_PROBE_SETTLE ?? 6000)
const PROFILE = process.env.EQ_PROBE_PROFILE ?? ''
const PROFILE_FIRST = process.env.EQ_PROBE_PROFILE_FIRST ?? ''
const IDLE = Number(process.env.EQ_PROBE_IDLE ?? 0)
const CELL = '[data-testid="bis-cell"]'
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function stage(): string {
  const dir = mkdtempSync(join(tmpdir(), 'eq-bisspeed-'))
  mkdirSync(join(dir, 'Logs'))
  const now = new Date()
  for (const f of readdirSync(SRC)) {
    const at = f.startsWith('eqlog_') ? join(dir, 'Logs', f) : join(dir, f)
    copyFileSync(join(SRC, f), at)
    utimesSync(at, now, now)
  }
  return dir
}

async function openTab(page: Page): Promise<void> {
  await page.waitForSelector('[data-testid="nav-gear"]', { timeout: 90_000 })
  await page.click('[data-testid="nav-gear"]')
  await page.waitForSelector('[data-testid="tab-bis"]', { timeout: 30_000 })
  await page.click('[data-testid="tab-bis"]')
  await page.waitForSelector(CELL, { timeout: 120_000 })
}

async function setUp(page: Page): Promise<void> {
  await page.waitForSelector('[data-testid="nav-gear"]', { timeout: 90_000 })
  await page.evaluate(() => {
    localStorage.setItem('eq.gear.classes', JSON.stringify({ '*': ['WAR', 'MNK', 'SHM'] }))
    localStorage.setItem('eq.gear.upgrade', JSON.stringify({ full: 11, fraction: 0 }))
    localStorage.setItem('eq.gear.tiers', JSON.stringify({ level: 55, obtainable: true, obtainableMargin: 5, countBuffs: true }))
  })
  await page.reload()
  await openTab(page)
  // The engine's first answers land in the first minute; the visits below measure a settled app.
  await wait(20_000)
}

interface Visit {
  /** a hash of every card's text and the summary line: two builds that draw the same sheet print the same one */
  drawn: string
  cards: number
  longSum: number
  longCount: number
  lastEnd: number
}

/**
 * One visit: Wish list, then Best in slot; times from the click, in page time. `first`: the window was reloaded and left
 * on the Overview, so the click is on the Gear area's nav row (it opens on Best in slot, the tab last shown there) and the
 * tab's code, its data and every hook's first answer are part of what is timed.
 */
async function visit(page: Page, first = false): Promise<Visit> {
  if (!first) {
    await page.click('[data-testid="tab-wishlist"]')
    await wait(1500)
  }
  const target = first ? 'nav-gear' : 'tab-bis'
  // A string, not a function: tsx wraps a named inner function in `__name`, which the page does not have.
  await page.evaluate(`((target) => {
    const w = window
    w.__lt = []
    if (w.__obs) w.__obs.disconnect()
    w.__obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lt.push([e.startTime, e.duration]) })
    w.__obs.observe({ type: 'longtask' })
    w.__cards = -1
    w.__t0 = performance.now()
    document.querySelector('[data-testid="' + target + '"]').click()
    const poll = () => { if (document.querySelector('[data-testid="bis-cell"]') !== null) w.__cards = performance.now() - w.__t0; else requestAnimationFrame(poll) }
    requestAnimationFrame(poll)
  })(${JSON.stringify(target)})`)
  await wait(SETTLE)
  return page.evaluate(() => {
    const w = window as unknown as { __lt: [number, number][]; __t0: number; __cards: number }
    const after = w.__lt.filter(([s]) => s >= w.__t0 - 5)
    const text = [document.querySelector('[data-testid="bis-summary"]'), ...Array.from(document.querySelectorAll('[data-testid="bis-cell"]'))].map((e) => e?.textContent ?? '').join('|')
    let h = 0
    for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0
    return {
      drawn: `${String(text.length)}:${(h >>> 0).toString(16)}`,
      cards: w.__cards,
      longSum: after.reduce((s, [, d]) => s + d, 0),
      longCount: after.length,
      lastEnd: after.reduce((m, [s, d]) => Math.max(m, s + d - w.__t0), 0)
    }
  })
}

async function profiled(page: Page): Promise<void> {
  if (PROFILE === '') return
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await page.click('[data-testid="tab-wishlist"]')
  await wait(1500)
  await cdp.send('Profiler.start')
  await page.click('[data-testid="tab-bis"]')
  await wait(SETTLE)
  const { profile } = (await cdp.send('Profiler.stop')) as { profile: unknown }
  writeFileSync(PROFILE, JSON.stringify(profile))
  console.log(`profile written: ${PROFILE}`)
}

async function main(): Promise<void> {
  if (SRC === '') throw new Error('EQ_PROBE_SRC=<folder of one character\'s log slice and exports> is required')
  buildIfStale()
  const installDir = stage()
  const userData = makeUserData()
  const launched = await launchApp({ installDir, userData })
  try {
    const page = await mainWindow(launched.app)
    page.on('console', (m) => {
      if (m.text().includes('[bis]')) console.log(`  console: ${m.text()}`)
    })
    await setUp(page)
    // The first open after a reload: the Overview for 20 s (the engine's first answers), then the Gear area.
    await page.click('[data-testid="nav-overview"]')
    await wait(1000)
    await page.reload()
    await page.waitForSelector('[data-testid="nav-gear"]', { timeout: 90_000 })
    await page.click('[data-testid="nav-overview"]')
    await wait(20_000)
    const cdp = PROFILE_FIRST === '' ? null : await page.context().newCDPSession(page)
    if (cdp !== null) {
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
      await cdp.send('Profiler.start')
    }
    const f = await visit(page, true)
    if (cdp !== null) {
      const { profile } = (await cdp.send('Profiler.stop')) as { profile: unknown }
      writeFileSync(PROFILE_FIRST, JSON.stringify(profile))
    }
    console.log(`first open: sheet ${f.drawn}, first card ${f.cards.toFixed(0)} ms, long tasks ${f.longSum.toFixed(0)} ms in ${String(f.longCount)}, settled at ${f.lastEnd.toFixed(0)} ms`)
    for (let i = 0; i < RUNS; i++) {
      const v = await visit(page)
      console.log(`visit ${String(i + 1)}: sheet ${v.drawn}, first card ${v.cards.toFixed(0)} ms, long tasks ${v.longSum.toFixed(0)} ms in ${String(v.longCount)}, settled at ${v.lastEnd.toFixed(0)} ms`)
    }
    await profiled(page)
    if (IDLE > 0) {
      // The window left on the Overview with nothing moving: the warm-up must cost nothing (no clock, change-driven).
      await page.click('[data-testid="nav-overview"]')
      await wait(SETTLE + 15_000)
      await page.evaluate(`(() => { window.__lt = []; })()`)
      await wait(IDLE)
      const idle = (await page.evaluate(`(() => window.__lt.reduce((s, x) => s + x[1], 0))()`)) as number
      console.log(`idle ${String(IDLE / 1000)} s on the Overview: long tasks ${idle.toFixed(0)} ms`)
    }
  } finally {
    await launched.close()
    await removeUserData(userData)
    await removeUserData(installDir)
  }
}

await main()
