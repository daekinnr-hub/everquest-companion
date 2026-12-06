/**
 * perfTourSteps.mts — the UI half of the version benchmark (perfTour.mts): click a left-nav row or a
 * sub-tab and time it until the screen is READY, then walk every tab the version's own nav offers.
 *
 * READY, defined so it holds on every build back to 0.1.60 without knowing any tab's content: the
 * `main` column has had no DOM change for 300 ms AND shows no loading state (an indeterminate
 * progressbar, a skeleton, a `*-loading` / `*-hydrating` testid, the engine launch banner, the log
 * read notes, or the words "Reading log") and has content, capped at 30 s. The time recorded is the LAST change
 * before that quiet window, measured inside the page from the click (no Playwright round trip in
 * it). The click is `element.click()`, so MUI draws no ripple; ripple nodes are ignored anyway.
 *
 * WHICH TABS: the version's own nav rows (`nav-<view>`), then for each the first tab bar inside
 * `main` (area tabs, Maps, Leveling, Pets sections, era tabs...), then the Quests pages (Plan, a
 * quest page). A stop a version lacks is simply absent from its record, so the report can say
 * "n/a (not in this version)". Stops are keyed by testid, which stays put when a label changes; tabs
 * of one bar that share a testid (Collections' chapters) add their label, counts stripped.
 *
 * NO NAMED FUNCTIONS INSIDE `evaluate` (tsx's `__name` trap, resourceProbeSignals.mts).
 */
import type { Page } from 'playwright-core'

/** One measured click. `ms` is null when the target was not on screen. */
export interface StopResult {
  stop: string
  label: string
  visit: number
  ms: number | null
  capped: boolean
  busySeen: boolean
  busyAtEnd: string
  mutations: number
}

/** What counts as "still loading", anywhere in `main`. */
const BUSY_SEL = [
  '[role="progressbar"]:not([aria-valuenow])',
  '.MuiSkeleton-root',
  '[data-testid$="-hydrating"]',
  '[data-testid$="-loading"]',
  '[data-testid="engine-launch-reading"]',
  '[data-testid="engine-launch-progress"]',
  '[data-testid="log-read-inline"]',
  '[data-testid="log-still-reading"]'
].join(', ')

export const QUIET_MS = 300
export const CAP_MS = 30_000

interface Measured { ms: number; capped: boolean; busySeen: boolean; busyAtEnd: string; mutations: number }

/**
 * Click `document.querySelectorAll(sel)[nth]` (or nothing, when `sel` is null) and wait for READY.
 * Null when the target is not there.
 */
export function measureStop(page: Page, sel: string | null, nth = 0, capMs = CAP_MS): Promise<Measured | null> {
  return page.evaluate(
    (a) =>
      new Promise<Measured | null>((resolve) => {
        const root = document.querySelector('main') ?? document.body
        const t0 = performance.now()
        const st = { last: t0, muts: 0, busySeen: false }
        const mo = new MutationObserver((recs) => {
          for (const r of recs) {
            const el = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement
            if (el?.closest('.MuiTouchRipple-root')) continue
            st.muts += 1
            st.last = performance.now()
          }
        })
        mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
        if (a.sel !== null) {
          const target = document.querySelectorAll(a.sel)[a.nth] as HTMLElement | undefined
          if (!target) {
            mo.disconnect()
            resolve(null)
            return
          }
          target.click()
        }
        const iv = setInterval(() => {
          const now = performance.now()
          const capped = now - t0 >= a.capMs
          if (!capped && now - st.last < a.quietMs) return
          const hit = root.querySelector(a.busySel)
          const empty = document.querySelector('[data-testid="app-content"] *') === null
          const text = /Reading log/.test(root.textContent ?? '')
          const named = hit ? (hit.getAttribute('data-testid') ?? hit.className.toString().split(' ')[0] ?? 'busy') : ''
          const busy = named !== '' ? named : empty ? 'no content yet' : text ? 'Reading log' : ''
          if (busy !== '') st.busySeen = true
          if (busy !== '' && !capped) return
          clearInterval(iv)
          mo.disconnect()
          resolve({ ms: Math.round(st.last - t0), capped, busySeen: st.busySeen, busyAtEnd: busy, mutations: st.muts })
        }, 16)
      }),
    { sel, nth, capMs, quietMs: QUIET_MS, busySel: BUSY_SEL }
  )
}

interface NavRow { key: string; label: string }

/** The version's own left-nav rows, in menu order (Overview first). Preferences and the GitHub link
 *  are not tabs; group headings, eye buttons and beta marks carry longer testids. */
export function navRows(page: Page): Promise<NavRow[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid^="nav-"]')]
      .map((el) => ({ key: el.getAttribute('data-testid') ?? '', label: (el.textContent ?? '').trim() }))
      .filter((r) => /^nav-[a-z0-9]+$/.test(r.key) && r.key !== 'nav-feedback' && r.key !== 'nav-preferences')
  )
}

interface TabInfo { key: string; label: string; selected: boolean }

const TAB_SEL = 'main [role="tablist"] [role="tab"]'

/** The tabs of the FIRST tab bar in `main` (their index in `TAB_SEL` order is their click handle). */
function firstTabBar(page: Page): Promise<TabInfo[]> {
  return page.evaluate(() => {
    const bar = document.querySelector('main [role="tablist"]')
    if (!bar) return []
    const tabs = [...bar.querySelectorAll('[role="tab"]')]
    const ids = tabs.map((t) => t.getAttribute('data-testid'))
    return tabs.map((t, i) => {
      const label = (t.textContent ?? '').trim()
      const name = label.replace(/[\d/()]+/g, ' ').replace(/\s+/g, ' ').trim()
      const id = ids[i]
      const unique = id !== null && ids.filter((x) => x === id).length === 1
      return { key: unique ? id : `${id ?? 'tab'}:${name}`, label, selected: t.getAttribute('aria-selected') === 'true' }
    })
  })
}

/** Records stops and counts visits per stop across the whole tour. */
class Recorder {
  readonly stops: StopResult[] = []
  /** Clicks that changed nothing at all (a disabled tab, such as an era not open yet). */
  readonly noops: string[] = []
  private readonly visits = new Map<string, number>()
  constructor(private readonly page: Page) {}

  mark(stop: string): void {
    this.visits.set(stop, (this.visits.get(stop) ?? 0) + 1)
  }

  async click(stop: string, label: string, sel: string, nth = 0): Promise<boolean> {
    const m = await measureStop(this.page, sel, nth).catch(() => null)
    if (m === null) return false
    if (m.mutations === 0) {
      if (!this.noops.includes(stop)) this.noops.push(stop)
      return true
    }
    this.mark(stop)
    this.stops.push({ stop, label, visit: this.visits.get(stop) ?? 1, ...m })
    return true
  }
}

/** The view's first tab bar: every tab but the one it landed on, then that one again. */
async function subTabs(rec: Recorder, page: Page, view: string): Promise<void> {
  const tabs = await firstTabBar(page)
  const landed = tabs.findIndex((t) => t.selected)
  if (landed >= 0) rec.mark(`${view} > ${tabs[landed].key}`)
  for (const [i, t] of tabs.entries()) {
    if (i !== landed) await rec.click(`${view} > ${t.key}`, t.label, TAB_SEL, i)
  }
  if (landed >= 0 && tabs.length > 1) await rec.click(`${view} > ${tabs[landed].key}`, tabs[landed].label, TAB_SEL, landed)
}

/** The Quests pages: the Plan (its door reads "Epic keep list" while the plan is empty, as in a fresh
 *  userData) and back, a quest's own page and back. */
async function questPages(rec: Recorder): Promise<void> {
  const back = '[data-testid="quests-to-list"]'
  const plan = '[data-testid="quests-open-plan"], [data-testid="quests-open-epics"]'
  if (await rec.click('nav-quests > plan', 'Plan', plan)) await rec.click('nav-quests > back to list', 'Back', back)
  if (await rec.click('nav-quests > quest page', 'first quest', '[data-testid="quests-row"] > button:not([data-testid])')) await rec.click('nav-quests > back to list', 'Back', back)
}

/** What the tour saw: the stops, and which nav rows this version has. */
export interface TourResult { stops: StopResult[]; nav: NavRow[]; noops: string[] }

/**
 * Walk the version's tabs `passes` times. Overview's first visit is the launch's own (perfTour.mts
 * times it), so pass 1 starts with the second row; pass 2 clicks every row again.
 */
export async function tour(page: Page, passes: number): Promise<TourResult> {
  const nav = await navRows(page)
  const rec = new Recorder(page)
  rec.mark('nav-overview')
  for (let pass = 1; pass <= passes; pass++) {
    for (const row of nav) {
      if (pass === 1 && row.key === 'nav-overview') continue
      if (!(await rec.click(row.key, row.label, `[data-testid="${row.key}"]`))) continue
      await subTabs(rec, page, row.key)
      if (row.key === 'nav-quests') await questPages(rec)
    }
  }
  return { stops: rec.stops, nav, noops: rec.noops }
}
