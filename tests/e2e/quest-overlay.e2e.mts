/**
 * Headless Electron spec for THE QUEST OVERLAY (plan D30, owner 2026-12-02: "a quest overlay so they
 * don't have to exit and come back to the app ... LIST VIEW only and very very simple, but have all
 * the icons"; "sort by what's next, or, what's closest zone, and have a ready").
 *
 * WIRING ONLY. What the rows hold, the sort, the Ready filter and the tick guard are unit-tested in
 * tests/questsOverlay.test.mts. What only the real app can show: the window opens as its own
 * `?kind=quests` window and says how to fill it, a quest added to the plan on the Quests tab of the
 * MAIN window reaches the OVERLAY window through the storage the two share, a Done box ticked in the
 * overlay is the tab's own stored tick (the tab shows it done) and a tick taken back on the tab
 * reaches the overlay, the sort and Ready switches redraw the list, and a row's hover card opens.
 * And the quest item warning (plan D31): a looted needed item, a merchant's offer for it and its sale
 * each fire their alert, and the overlay's count follows the loot and the sale. Round 3 (owner's
 * answers, 2026-12-02): Ready starts on; Focus shows the current step and the next two; the Status
 * section shows each moment, newest first; the Event log lists them; the three alerts ship silent.
 * And (owner, 2026-12-03) a row's map-marker button copies a /waypoint to its step's spot
 * (questOverlayWaySteps.mts). And (owner, 2026-12-16) a step whose mob is in several zones is here in each
 * (questOverlayZoneSteps.mts).
 *
 * Run: `npm run test:e2e -- quest-overlay`. Set `EQ_E2E_SHOTS=<folder>` for screenshots of the
 * overlay (both sorts, Ready on and off, a hover card); nothing asserts on them.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, overlayWindow } from './appWindow.mjs'
import { launchOnFixture, writeInventoryItems, type FixtureLog } from './logFixture.mjs'
import { stepFocusContext, stepReadyOffOrder, stepThisZone, stepTickKeepsTree, stepTree, stepTwoQuests } from './questOverlayTreeSteps.mjs'
import { stepWayCopy } from './questOverlayWaySteps.mjs'
import { stepSortFocus } from './questOverlayFocusSteps.mjs'
import { stepSayLines } from './questOverlaySaySteps.mjs'
import { stepSeveralZones } from './questOverlayZoneSteps.mjs'

const QUEST = "Zimel's Blades (SoulFire)"
const OVERLAY = '[data-testid="quest-overlay"]'
const ROW = '[data-testid="quest-overlay-row"]'
const EMPTY = '[data-testid="quest-overlay-empty"]'
const DONE = '[data-testid="quest-overlay-done"]'

interface Bridge {
  toggleOverlay: (k: string) => Promise<boolean>
}

const text = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => el.textContent ?? '').catch(() => '')
const attr = (p: Page, sel: string, name: string): Promise<string | null> => p.$eval(sel, (el, n) => el.getAttribute(n), name).catch(() => null)

let APP: ElectronApplication | null = null

/** A picture of the hidden overlay window (capturePage, as spellSetsSteps.mts takes them). */
async function shoot(p: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '' || APP === null) return
  try {
    const win = await APP.browserWindow(p)
    const b64 = await win.evaluate(async (w) => {
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      w.webContents.invalidate()
      await new Promise((r) => setTimeout(r, 300))
      await w.webContents.capturePage(rect, { stayHidden: true }).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 300))
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (err) {
    console.log(`shot ${name}: ${String(err)}`)
  }
}

async function stepOpen(page: Page, app: ElectronApplication): Promise<Page | null> {
  await page.evaluate(() => (window as unknown as { eq: Bridge }).eq.toggleOverlay('quests'))
  const overlay = await overlayWindow(app, 'quests')
  check('the Overlay menu opens a ?kind=quests window', overlay !== null)
  if (!overlay) return null
  const mounted = await settle(() => countOf(overlay, OVERLAY), (n) => n === 1, { timeoutMs: 20_000 })
  check('the window draws the quest overlay', mounted === 1)
  const empty = await settle(() => text(overlay, EMPTY), (t) => t.includes('Add quests to your plan'), { timeoutMs: 60_000 })
  check('with an empty plan it says how to fill it', empty.includes('Add quests to your plan'), empty)
  check('Ready starts on for a player who never touched it', (await attr(overlay, OVERLAY, 'data-ready')) === 'true')
  check('Focus starts off and Status on', (await attr(overlay, OVERLAY, 'data-focus')) === 'false' && (await attr(overlay, OVERLAY, 'data-status')) === 'true')
  return overlay
}

/** Open the Quests tab, find the quest and add it to the plan. */
async function stepAddToPlan(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  await page.waitForSelector('[data-testid="quests-browse"]', { timeout: 60_000 })
  await page.fill('input[data-testid="quests-search"]', QUEST)
  const sel = `[data-testid="quests-row"][data-page="${QUEST.replace(/"/g, '\\"')}"]`
  await page.waitForSelector(sel, { timeout: 30_000 })
  await page.evaluate((s) => (document.querySelector(s)?.querySelector('button.MuiButtonBase-root:not([data-testid])') as HTMLElement | null)?.click(), sel)
  await page.waitForSelector('[data-testid="quests-page"]', { timeout: 15_000 })
  await page.click('[data-testid="quests-plan-toggle"]')
  return check('the quest page adds the quest to the plan', await page.waitForSelector('[data-testid="quests-nav-plan"]', { timeout: 10_000 }).then(() => true, () => false))
}

/** The key of a todo row with a Done box. */
const todoKey = (overlay: Page): Promise<string | null> =>
  overlay.evaluate(
    ([row, done]) => {
      // a list row, not the Next box's (ticking the Next moves it into the list, by design)
      for (const r of document.querySelectorAll(row)) if (r.getAttribute('data-state') === 'todo' && r.querySelector(done) && r.closest('[data-testid="quest-overlay-next"]') === null) return r.getAttribute('data-key')
      return null
    },
    [ROW, DONE] as const
  )

/** The tab's own Done box for the step (graph node or list row alike): 'done', 'open', or null when absent. */
const tabBox = (page: Page, key: string): Promise<string | null> =>
  page.evaluate((k) => {
    const box = document.querySelector<HTMLInputElement>(`input[data-testid="quest-done-box"][data-key="${CSS.escape(k)}"]`)
    return box === null ? null : box.checked ? 'done' : 'open'
  }, key)

async function stepTick(page: Page, overlay: Page): Promise<void> {
  const STEP = ROW
  const readyRows = await settle(() => countOf(overlay, STEP), (n) => n > 0, { timeoutMs: 60_000 })
  await shoot(overlay, 'quest-overlay-ready-default')
  // Ready is on by default; the steps below want every open step, so it goes off (and is tested on again later)
  await overlay.click('[data-testid="quest-overlay-ready"]')
  const offRows = await settle(() => countOf(overlay, STEP), (n) => n > readyRows, { timeoutMs: 10_000 })
  check('Ready off from its default shows the steps it hid', offRows > readyRows && (await attr(overlay, OVERLAY, 'data-ready')) === 'false', `${String(readyRows)} -> ${String(offRows)}`)
  await stepReadyOffOrder(overlay, shoot)
  const rows = await settle(() => countOf(overlay, ROW), (n) => n > 0, { timeoutMs: 60_000 })
  if (!check('the plan reaches the overlay as rows', rows > 0, `${String(rows)} rows`)) return
  const marks = await countOf(overlay, '[data-testid="quest-overlay-mark"] svg')
  check('rows carry their marks as icons', marks > 0, `${String(marks)} icons`)
  await shoot(overlay, 'quest-overlay-next')
  const key = await todoKey(overlay)
  if (!check('a todo row carries a Done box', key !== null)) return
  const k = key ?? ''
  await stepTickKeepsTree(overlay, k, () => overlay.click(`${DONE}[data-key="${k}"]`))
  const struck = await settle(() => attr(overlay, `${ROW}[data-key="${k}"]`, 'data-state'), (s) => s === 'done', { timeoutMs: 15_000 })
  check('ticking the overlay row marks it done there, kept on screen struck', struck === 'done', String(struck))
  await page.click('[data-testid="quests-nav-plan"]')
  const inTab = await settle(() => tabBox(page, k), (s) => s === 'done', { timeoutMs: 15_000 })
  check('the Quests tab shows the step done: the overlay wrote the tab\'s own tick', inTab === 'done', String(inTab))
  await page.click(`[data-testid="quest-done-box"][data-key="${k}"]`)
  const back = await settle(() => attr(overlay, `${ROW}[data-key="${k}"]`, 'data-state'), (s) => s === 'todo' || s === 'ready', { timeoutMs: 15_000 })
  check('unticking it on the tab reaches the overlay', back === 'todo' || back === 'ready', String(back))
}

async function stepSwitches(overlay: Page): Promise<void> {
  const before = await countOf(overlay, ROW)
  await overlay.click('[data-testid="quest-overlay-sort-zone"]')
  const sort = await settle(() => attr(overlay, OVERLAY, 'data-sort'), (s) => s === 'zone', { timeoutMs: 10_000 })
  const headers = await countOf(overlay, '[data-testid="quest-overlay-zone"]')
  check('Closest zone groups the rows under zone headers', sort === 'zone' && headers > 0, `${String(sort)} headers=${String(headers)}`)
  await shoot(overlay, 'quest-overlay-zone')
  await overlay.click('[data-testid="quest-overlay-ready"]')
  const ready = await settle(() => attr(overlay, OVERLAY, 'data-ready'), (s) => s === 'true', { timeoutMs: 10_000 })
  const after = await countOf(overlay, ROW)
  const hidden = await text(overlay, '[data-testid="quest-overlay-hidden"]')
  check('Ready hides steps that lack something and says how many', ready === 'true' && after < before && /\d+ more not ready/.test(hidden), `${String(before)} -> ${String(after)}; "${hidden}"`)
  await shoot(overlay, 'quest-overlay-zone-ready')
  await overlay.click('[data-testid="quest-overlay-sort-next"]')
  await settle(() => attr(overlay, OVERLAY, 'data-sort'), (s) => s === 'next', { timeoutMs: 10_000 })
  await shoot(overlay, 'quest-overlay-next-ready')
  await overlay.click('[data-testid="quest-overlay-ready"]')
  const off = await settle(() => countOf(overlay, ROW), (n) => n === before, { timeoutMs: 10_000 })
  check('Ready off shows every open step again', off === before, `${String(off)} of ${String(before)}`)
  await overlay.hover(`${ROW} >> nth=0`)
  const card = await settle(() => countOf(overlay, '[data-testid="quest-overlay-card"]'), (n) => n === 1, { timeoutMs: 5_000 })
  check('hovering a row opens its card', card === 1)
  const top = await overlay.evaluate(() => {
    const c = document.querySelector('[data-testid="quest-overlay-card"]')
    return { id: c?.firstElementChild?.getAttribute('data-testid') ?? '', text: c?.firstElementChild?.textContent ?? '' }
  })
  check("the card's first line says what the step takes (and gives)", top.id === 'quest-overlay-card-focus' && /^(Turn in|Kill|Loot|Buy|Get|Say|Talk to|Go to|Bring|Combine|Do quest|Do)[,:]/.test(top.text), `${top.id}: ${top.text}`)
  await shoot(overlay, 'quest-overlay-hover')
  await overlay.mouse.move(0, 0)
  await stepFocus(overlay, before)
}

/** Owner, 2026-12-02: "add a FOCUS chip/button that shows only the current step + next 2. Show all by
 *  default": fewer rows, a "more after these" line, the steps that go together bracketed; off again
 *  shows everything. */
async function stepFocus(overlay: Page, all: number): Promise<void> {
  await overlay.click('[data-testid="quest-overlay-focus"]')
  const on = await settle(() => attr(overlay, OVERLAY, 'data-focus'), (s) => s === 'true', { timeoutMs: 10_000 })
  const rows = await countOf(overlay, ROW)
  const more = await text(overlay, '[data-testid="quest-overlay-hidden"]')
  check('Focus shows the current step and the next two (sets of steps that go together count once)', on === 'true' && rows < all && /\d+ more after these/.test(more), `${String(all)} -> ${String(rows)}; "${more}"`)
  await stepFocusContext(overlay)
  await shoot(overlay, 'quest-overlay-focus')
  await overlay.click('[data-testid="quest-overlay-focus"]')
  const off = await settle(() => countOf(overlay, ROW), (n) => n === all, { timeoutMs: 10_000 })
  check('Focus off shows every step again', off === all, `${String(off)} of ${String(all)}`)
}

/** The overlay row for the champagne purchase and its count text. */
const champagneCount = (overlay: Page): Promise<string> =>
  overlay.evaluate((row) => {
    for (const r of document.querySelectorAll(row)) if ((r.textContent ?? '').includes("Drom's Champagne") && r.querySelector('[data-testid="quest-overlay-count"]')) return r.querySelector('[data-testid="quest-overlay-count"]')?.textContent ?? ''
    return ''
  }, ROW)

interface FiresBridge {
  getAppFires: () => Promise<Record<string, { matchedText: string }[]>>
}
const fires = (page: Page, id: string): Promise<string[]> =>
  page.evaluate(async (k) => ((await (window as unknown as { eq: FiresBridge }).eq.getAppFires())[k] ?? []).map((f) => f.matchedText), id)

/** Plan D31 wiring: a looted needed item raises the quiet note at once, and the overlay's count once the
 *  export holds it (held counts come from the export only, owner 2026-12-06); a merchant's offer raises the
 *  loud warning; the sale raises the loss and the count goes back down. */
async function stepItemWarning(page: Page, overlay: Page, log: FixtureLog): Promise<void> {
  const before = await settle(() => champagneCount(overlay), (t) => t !== '', { timeoutMs: 10_000 })
  if (!check('the champagne step shows its count', before !== '', before)) return
  log.append("--You have looted a Drom's Champagne from a bartender's corpse.--")
  const keep = await settle(() => fires(page, 'quest-item-keep'), (f) => f.length > 0, { timeoutMs: 15_000 })
  check('a looted needed item raises the "Keep" note', keep.some((t) => t.startsWith("Keep: Drom's Champagne")), keep.join(' | '))
  check("…and alone does not move the overlay's count: held comes from the export", (await champagneCount(overlay)) === before, before)
  writeInventoryItems(log.installDir, ["Drom's Champagne"])
  const after = await settle(() => champagneCount(overlay), (t) => t !== before, { timeoutMs: 30_000 })
  check("the export holding it moves the overlay's count", after !== before, `${before} -> ${after}`)
  // the sale's log second must fall after the export was written, or the export already reflects it
  await new Promise((r) => setTimeout(r, 1_100))
  const s1 = await settle(() => statusLines(overlay), (l) => l.length > 0, { timeoutMs: 10_000 })
  check('the Status section shows the loot at once', (s1[0] ?? '').startsWith("Keep: Drom's Champagne"), s1.join(' | '))
  log.append("Gnarl Fenwick told you, 'I'll give you 5 copper per Drom's Champagne'")
  const offer = await settle(() => fires(page, 'quest-item-offer'), (f) => f.length > 0, { timeoutMs: 15_000 })
  check("a merchant's offer for it raises the warning before any sale", offer.some((t) => t.includes('is needed for')), offer.join(' | '))
  const s2 = await settle(() => statusLines(overlay), (l) => l.length === 2, { timeoutMs: 10_000 })
  check('…newest first in the Status section', s2[0] === "Needed: Drom's Champagne offered to a merchant", s2.join(' | '))
  log.append("You receive 5 copper from Gnarl Fenwick for the Drom's Champagne(s).")
  const lost = await settle(() => fires(page, 'quest-item-lost'), (f) => f.length > 0, { timeoutMs: 15_000 })
  check('the sale raises the loss', lost.some((t) => t.startsWith("You sold a Drom's Champagne")), lost.join(' | '))
  const back = await settle(() => champagneCount(overlay), (t) => t === before, { timeoutMs: 15_000 })
  check('…and the sold one no longer reads held', back === before, `${after} -> ${back}`)
  const s3 = await settle(() => statusLines(overlay), (l) => (l[0] ?? '').startsWith('Sold:'), { timeoutMs: 10_000 })
  check('the Status section keeps the newest two: the sale, then the offer', s3.length === 2 && (s3[0] ?? '').startsWith("Sold: Drom's Champagne, now") && (s3[1] ?? '').startsWith('Needed:'), s3.join(' | '))
  await shoot(overlay, 'quest-overlay-after-sale')
  await overlay.click('[data-testid="quest-overlay-focus"]')
  await settle(() => attr(overlay, OVERLAY, 'data-focus'), (s) => s === 'true', { timeoutMs: 10_000 })
  await shoot(overlay, 'quest-overlay-focus-status')
  await overlay.click('[data-testid="quest-overlay-status-toggle"]')
  const gone = await settle(() => countOf(overlay, '[data-testid="quest-overlay-status"]'), (n) => n === 0, { timeoutMs: 10_000 })
  check('the Status switch hides the section', gone === 0)
  await overlay.click('[data-testid="quest-overlay-status-toggle"]')
  await overlay.click('[data-testid="quest-overlay-focus"]')
}

const statusLines = (overlay: Page): Promise<string[]> =>
  overlay.evaluate(() => [...document.querySelectorAll('[data-testid="quest-overlay-status-line"]')].map((e) => e.lastElementChild?.textContent ?? ''))

/** Owner, 2026-12-02: the warning is "a message in the Event log": each moment is one line there. */
async function stepEventLog(page: Page, app: ElectronApplication): Promise<void> {
  await page.evaluate(() => (window as unknown as { eq: Bridge }).eq.toggleOverlay('events'))
  const events = await overlayWindow(app, 'events')
  if (!check('the Event log overlay opens', events !== null) || events === null) return
  const lines = await settle(
    () => events.evaluate(() => [...document.querySelectorAll('[data-testid="feed-quest-item"]')].map((e) => e.getAttribute('data-signal') ?? '')),
    (l) => l.length >= 3,
    { timeoutMs: 20_000 }
  )
  check('the Event log lists the loot, the offer and the sale, newest first', lines.slice(0, 3).join(',') === 'questItemLost,questItemOffer,questItemKeep', lines.join(','))
  await shoot(events, 'event-log-quest-items')
}

interface AlertsBridge {
  listAlerts: () => Promise<{ id: string; volume?: number }[]>
}

/** Owner, 2026-12-02: "this better be opt in": after a fresh seed the three alerts play nothing (volume
 *  0, the Alerts row says "off"), while they still fired above. */
async function stepSilent(page: Page): Promise<void> {
  const vols = await page.evaluate(async () => (await (window as unknown as { eq: AlertsBridge }).eq.listAlerts()).filter((a) => a.id.startsWith('quest-item-')).map((a) => `${a.id}=${String(a.volume)}`))
  check('the three quest item alerts ship silent (volume 0)', vols.length === 3 && vols.every((v) => v.endsWith('=0')), vols.join(', '))
  await page.click('[data-testid="nav-alerts"]', { timeout: 30_000 })
  await page.fill('[data-testid="alerts-search"] input', 'Quest item')
  const off = await settle(
    () => page.evaluate(() => [...document.querySelectorAll('[data-alert-id^="quest-item-"] [data-testid="alert-volume"]')].map((e) => e.textContent ?? '')),
    (l) => l.length === 3,
    { timeoutMs: 15_000 }
  )
  check('the Alerts tab shows each one\'s sound off', off.length === 3 && off.every((t) => t.includes('off')), off.join(' | '))
  await shoot(page, 'alerts-quest-items-sound-off')
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close, log } = await launchOnFixture('e2e-copy.log')
  APP = app
  const page = await mainWindow(app)
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  try {
    await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
    const overlay = await stepOpen(page, app)
    if (overlay) {
      overlay.on('console', (m) => {
        if (m.type() === 'error') errors.push(`quest overlay: ${m.text()}`)
      })
      await shoot(overlay, 'quest-overlay-empty')
      if (await stepAddToPlan(page)) {
        await stepTree(overlay, shoot)
        await stepTick(page, overlay)
        await stepWayCopy(app, overlay)
        await stepSortFocus(app, overlay)
        await stepSwitches(overlay)
        await stepItemWarning(page, overlay, log)
        await stepThisZone(overlay, log, shoot)
        await stepTwoQuests(page, overlay, shoot)
        await stepSeveralZones(page, overlay, log, shoot)
        await stepSayLines({ app, page, overlay, log, shoot })
        await stepEventLog(page, app)
        await stepSilent(page)
      }
    }
    check('no renderer console errors in either window', errors.length === 0, errors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'quest-overlay')
    await close()
  }
  reportRun()
}

void main()
