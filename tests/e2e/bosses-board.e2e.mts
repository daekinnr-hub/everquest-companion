/**
 * Headless Electron integration test for the RAID TARGETS BOARD's List view, detail panel and notepad
 * (owner-approved redesign, 2026-12-11). The rules themselves are unit-tested (tests/raidBoard.test.mts:
 * the hover / pin store; tests/raidNotes.test.mts: the notes' normalizer); what needs a real app is the
 * WIRING:
 *
 *   1. The List toggle draws rows beside the detail panel on the right, which shows the summary until a
 *      boss is hovered. Resting the pointer on a row shows THAT boss (no circle-i any more, owner
 *      2026-12-12); the panel's pin keeps it while another row is hovered; the close and Escape go back
 *      to the summary; focusing a row shows it.
 *   0. A fresh install opens on Tile, Comfortable, and the switch reads TILE | LIST (owner, 2026-12-15).
 *   2. The four sizes (Compact, Medium, Comfortable, Large; owner 2026-12-12) in BOTH views: each draws
 *      every entry at that size, each is bigger than the one before, hovering still fills the panel, and
 *      the choice is one stored word that survives the restart below.
 *   3. A note typed in the notepad's popover is saved (the icon fills) and SURVIVES A RESTART: two
 *      launches, one userData dir, through a real process exit. The note is per install (settings
 *      store), so it is the same one the second launch reads.
 *   4. "Show mini bosses" (owner, 2026-12-15): off on a fresh install, so a mini is not drawn and the Kunark
 *      panel, Karnor's Castle and the tally count the bosses alone; a search naming a mini finds it with the note;
 *      on draws it and every count takes the minis back; the switch survives the restart. Which targets are minis
 *      and the counts themselves are unit-tested (tests/raidMinis.test.mts).
 *
 * Staged on the committed telemetry fixture, as bosses-hide is: the roster needs no kills for this.
 * Run: `node --import tsx tests/e2e/run-all.mts bosses` (or node --import tsx this file).
 */
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle, settleGone, sleep } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'
import { expectNoBrokenWords } from './layoutGuards.mjs'
import { shootWindow } from './windowShot.mjs'

const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const NAV_BOSSES = '[data-testid="nav-bosses"]'
const MODE = '[data-testid="boss-mode"]'
const LIST = '[data-testid="boss-layout-list"]'
const ROW = '[data-testid="boss-row"]'
const TILE = '[data-testid="boss-layout-tile"]'
const CARD = '[data-testid="boss-card"]'
const SIZES = ['compact', 'medium', 'comfortable', 'large'] as const
const DENSITY_ON = '[data-testid="boss-density"] .Mui-selected'
const PANEL = '[data-testid="boss-detail-panel"]'
const DETAIL = '[data-testid="boss-detail"]'
const SUMMARY = '[data-testid="boss-detail-summary"]'
const PIN = '[data-testid="boss-detail-pin"]'
const CLOSE = '[data-testid="boss-detail-close"]'
const NOTE = '[data-testid="boss-note"]'
const NOTE_TEXT = '[data-testid="boss-note-text"]'
const NOTE_POPOVER = '[data-testid="boss-note-popover"]'
const NOTE_LINE = 'E2E note: bring fire resist'
const MINIS = '[data-testid="boss-show-minis"]'
const MINIS_NOTE = '[data-testid="boss-minis-note"]'
/** a Karnor's Castle mini (bosses.json `mini`) */
const A_MINI = '[data-boss="Atrox Protector"]'

async function openBosses(page: Page): Promise<boolean> {
  await page.click(NAV_BOSSES, { timeout: 30_000 })
  return page.waitForSelector(MODE, { timeout: 60_000 }).then(
    () => true,
    () => false
  )
}

/** The row's boss name (`data-boss`; rows carry no hover title, it popped over the panel). */
async function rowName(page: Page, n: number): Promise<string> {
  return (await page.getAttribute(`${ROW} >> nth=${String(n)}`, 'data-boss')) ?? ''
}

/** Rest the pointer on a row's name (its middle-left, away from the icons) and wait for the panel. */
async function restOn(page: Page, n: number): Promise<string | null> {
  const box = await page.locator(ROW).nth(n).boundingBox()
  if (box) await page.mouse.move(box.x + 60, box.y + box.height / 2)
  await sleep(500)
  return shownName(page)
}

const shownName = (page: Page): Promise<string | null> => page.getAttribute(DETAIL, 'data-boss', { timeout: 2_000 }).catch(() => null)

/** A fresh install (owner, 2026-12-15: "flip the order so tile is before list and default to tile with comfortable"). */
async function stepDefaults(page: Page): Promise<void> {
  const cards = await settle(() => countOf(page, `${CARD}[data-density="comfortable"]`), (n) => n > 0, { timeoutMs: 30_000 })
  check('a fresh install opens on Tile, Comfortable', cards > 0 && (await countOf(page, ROW)) === 0 && (await page.textContent(DENSITY_ON))?.trim() === 'Comfortable')
  const order = await page.$$eval('[data-testid="boss-layout"] button', (bs) => bs.map((b) => b.getAttribute('data-testid')))
  check('…and the switch reads TILE | LIST', order.join() === 'boss-layout-tile,boss-layout-list', order.join())
}

async function stepPanel(page: Page): Promise<void> {
  await page.click(LIST, { timeout: 15_000 })
  const rows = await settle(() => countOf(page, ROW), (n) => n > 2, { timeoutMs: 30_000 })
  if (!check('the List toggle draws rows', rows > 2, `${String(rows)} rows`)) return
  check('…with the detail panel on the right, showing the summary', (await countOf(page, PANEL)) === 1 && (await countOf(page, SUMMARY)) === 1)
  // Overall (the default): D4 to D0 and a D? row, so the summary adds up to the tally (2026-12-14; the sum is unit-tested)
  check('…whose Overall rows are D4 to D0 and D?', (await countOf(page, `${SUMMARY} [data-testid^="boss-summary-row-"]`)) === 6 && (await countOf(page, `${SUMMARY} [data-testid="boss-summary-row-D?"]`)) === 1)
  check('…and no circle-i anywhere', (await countOf(page, '[data-testid="boss-info"]')) === 0)
  await expectNoBrokenWords(page, '[data-testid="app-content"]', 'Raid Targets, List view')
  check('…and no native hover title on a row (it popped over the panel)', (await countOf(page, `${ROW}[title]`)) === 0)
  const box = await page.locator(PANEL).boundingBox()
  const row = await page.locator(ROW).first().boundingBox()
  check('the panel is a column right of the rows', box !== null && row !== null && box.x > row.x + row.width - 1, `${String(box?.x)} vs ${String(row?.x)}+${String(row?.width)}`)
  const [a, b, c] = [await rowName(page, 0), await rowName(page, 1), await rowName(page, 2)]

  check('RESTING ON A ROW SHOWS THAT BOSS in the panel', (await restOn(page, 0)) === a, a)
  check('…without routing to the mob page (the toolbar is still here)', (await countOf(page, MODE)) === 1)
  await page.mouse.move(4, 4)
  await sleep(400)
  check('…and the panel keeps it once the pointer leaves (sticky)', (await shownName(page)) === a)

  await restOn(page, 0)
  await page.click(PIN, { timeout: 8_000 })
  check('the header pin pins it', (await page.getAttribute(PIN, 'aria-pressed')) === 'true')
  check('…and a pinned boss stays while another row is hovered', (await restOn(page, 1)) === a)
  await page.click(PIN, { timeout: 8_000 })
  check('…until it is unpinned', (await page.getAttribute(PIN, 'aria-pressed')) === 'false')
  check('then hover moves the panel again', (await restOn(page, 1)) === b, b)

  await page.click(CLOSE, { timeout: 8_000 })
  check('the panel close goes back to the summary', (await settleGone(page, DETAIL, { timeoutMs: 8_000 })) && (await countOf(page, SUMMARY)) === 1)

  await restOn(page, 0)
  await page.mouse.move(4, 4)
  await page.keyboard.press('Escape')
  check('Escape goes back to the summary', await settleGone(page, DETAIL, { timeoutMs: 8_000 }))

  await page.locator(ROW).nth(2).focus()
  const focused = await settle(() => shownName(page), (v) => v === c, { timeoutMs: 5_000 })
  check('focusing a row shows it (the keyboard)', focused === c, `${String(focused)} vs ${c}`)
  await page.keyboard.press('Escape')
  await settleGone(page, DETAIL, { timeoutMs: 8_000 })
}

/** What the minis switch moves, read in one paint: the switch, a mini drawn, the Kunark panel's, Karnor's Castle's and the tally's denominators. */
async function minisView(page: Page): Promise<{ on: boolean | null; mini: number; kunark: number; karnor: number; tally: number }> {
  // the texts only: no named function inside the page (the transpiler's `__name` helper does not exist there)
  const raw = await page.evaluate(
    (sel) => ({
      on: document.querySelector(sel.minis) === null ? null : document.querySelector(`${sel.minis}[aria-pressed="true"]`) !== null,
      mini: document.querySelectorAll(sel.mini).length,
      kunark: document.querySelector('[data-testid="boss-era-panel"][data-era="kunark"] [data-testid="boss-era-tally"]')?.textContent ?? '',
      karnor:
        [...document.querySelectorAll('[data-testid="boss-section"]')]
          .find((n) => n.textContent?.includes("Karnor's Castle (") === true)
          ?.querySelector('[data-testid="boss-zone-count"]')?.textContent ?? '',
      tally: document.querySelector('[data-testid="boss-tally"]')?.textContent ?? ''
    }),
    { minis: MINIS, mini: A_MINI }
  )
  const total = (text: string, re: RegExp): number => Number(re.exec(text)?.[1] ?? -1)
  return { on: raw.on, mini: raw.mini, kunark: total(raw.kunark, /\/(\d+)\)/), karnor: total(raw.karnor, /\/(\d+)\)/), tally: total(raw.tally, /\/ (\d+) defeated/) }
}

/** Off on a fresh install, the search exception and its note, then on: every count takes the minis back. Left ON for the restart. */
async function stepMinis(page: Page): Promise<void> {
  const off = await settle(() => minisView(page), (v) => v.on === false && v.kunark > 0 && v.karnor > 0, { timeoutMs: 15_000 })
  check('"Show mini bosses" is in the toolbar, OFF on a fresh install', off.on === false)
  check('…so a mini is not drawn, and the Kunark panel and Karnor\'s Castle count the bosses alone', off.mini === 0 && off.karnor === 1, JSON.stringify(off))
  const search = page.getByLabel('Search target')
  await search.fill('atrox')
  const found = await settle(() => countOf(page, A_MINI), (n) => n === 1, { timeoutMs: 15_000 })
  check('a search that names a hidden mini finds it', found === 1)
  check('…and says so', ((await page.textContent(MINIS_NOTE, { timeout: 8_000 })) ?? '').startsWith('Mini bosses hidden: showing'))
  await search.fill('')
  check('…until the search is cleared', await settleGone(page, A_MINI, { timeoutMs: 15_000 }))
  await page.click(MINIS, { timeout: 8_000 })
  const on = await settle(() => minisView(page), (v) => v.on === true && v.mini === 1, { timeoutMs: 15_000 })
  check('switched on, the mini is drawn', on.mini === 1)
  check('…and every count takes the minis back (Kunark panel, Karnor\'s Castle, the tally)', on.kunark > off.kunark && on.karnor > off.karnor && on.tally > off.tally, `${JSON.stringify(off)} -> ${JSON.stringify(on)}`)
  check('…with no note (nothing is hidden)', (await countOf(page, MINIS_NOTE)) === 0)
}

/** Every entry of a view at one size: how many entries, how many at that size, the first one's box. */
async function sized(page: Page, entry: string, d: string): Promise<{ all: number; at: number; w: number; h: number }> {
  const all = await countOf(page, entry)
  const at = await countOf(page, `${entry}[data-density="${d}"]`)
  const box = await page.locator(entry).first().boundingBox()
  return { all, at, w: box?.width ?? 0, h: box?.height ?? 0 }
}

/** Each size in each view; with EQ_E2E_SHOTS set, a picture of each (the note's pencil beside the quest clipboard, 2026-12-15). */
async function stepSizes(app: ElectronApplication, page: Page): Promise<void> {
  for (const [layout, toggle, entry] of [['Tile', TILE, CARD], ['List', LIST, ROW]] as const) {
    await page.click(toggle, { timeout: 15_000 })
    await settle(() => countOf(page, entry), (n) => n > 0, { timeoutMs: 15_000 })
    check(`${layout} offers the four sizes`, (await countOf(page, '[data-testid="boss-density"] button')) === 4)
    let prev: { w: number; h: number } | null = null
    for (const d of SIZES) {
      await page.click(`[data-testid="boss-density-${d}"]`, { timeout: 15_000 })
      const got = await settle(() => sized(page, entry, d), (v) => v.all > 0 && v.at === v.all, { timeoutMs: 15_000 })
      check(`${layout} ${d.toUpperCase()}: every entry at that size`, got.all > 0 && got.at === got.all, `${String(got.at)} of ${String(got.all)}`)
      // Tile: each card wider than the last; List: a column only widens, and a row never gets shorter
      const bigger = prev === null || (layout === 'Tile' ? got.w > prev.w : got.h >= prev.h)
      check(`…bigger than the size before it`, bigger, `${String(Math.round(got.w))}x${String(Math.round(got.h))} after ${prev ? `${String(Math.round(prev.w))}x${String(Math.round(prev.h))}` : '-'}`)
      prev = got
      await shootWindow(app, page, `bosses-${layout.toLowerCase()}-${d}`)
      // a fresh install stores nothing until a size is chosen, and nothing reads as Comfortable (the default since 2026-12-15)
      check('…the stored word', ((await page.evaluate(() => localStorage.getItem('eq.bossDensity'))) ?? 'comfortable') === d)
    }
    const box = await page.locator(entry).first().boundingBox()
    if (box) await page.mouse.move(box.x + 30, box.y + 20)
    await sleep(500)
    check(`${layout} LARGE: resting on a boss still fills the panel on the right`, (await shownName(page)) === (await page.getAttribute(`${entry} >> nth=0`, 'data-boss')))
    await page.keyboard.press('Escape')
  }
  // leave it on List Medium: the restart reads both back
  await page.click('[data-testid="boss-density-medium"]', { timeout: 15_000 })
  await settle(() => countOf(page, `${ROW}[data-density="medium"]`), (n) => n > 0, { timeoutMs: 15_000 })
}

async function stepNote(page: Page): Promise<string | null> {
  const name = await rowName(page, 0)
  await page.click(`${ROW} >> nth=0 >> ${NOTE}`, { timeout: 15_000 })
  if (!check('the notepad opens its popover', (await settle(() => countOf(page, NOTE_POPOVER), (n) => n === 1, { timeoutMs: 8_000 })) === 1)) return null
  check('…without routing to the mob page', (await countOf(page, MODE)) === 1)
  await page.waitForSelector(`${NOTE_TEXT}:not([disabled])`, { timeout: 10_000 })
  await page.fill(NOTE_TEXT, `${NOTE_LINE}\nsecond line`)
  await sleep(1200)
  await page.keyboard.press('Escape')
  await settleGone(page, NOTE_POPOVER, { timeoutMs: 8_000 })
  const has = await settle(() => page.getAttribute(`${ROW} >> nth=0 >> ${NOTE}`, 'data-has-note'), (v) => v === 'true', { timeoutMs: 8_000 })
  check('the icon fills once the boss has a note', has === 'true')
  return name
}

async function launchTwo(log: FixtureLog, userData: string, name: string): Promise<void> {
  console.log('launch 2: the SAME userData dir, a new process — the note survives…')
  const second = await launchOnFixture(log, { userData })
  let page: Page | null = null
  try {
    page = await mainWindow(second.app)
    await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
    if (check('the Bosses tab opens again', await openBosses(page))) {
      await settle(() => countOf(page as Page, ROW), (n) => n > 0, { timeoutMs: 30_000 })
      check('…on the List the player chose (remembered)', (await countOf(page, ROW)) > 0)
      const minis = await settle(() => minisView(page as Page), (v) => v.on === true && v.mini === 1, { timeoutMs: 10_000 })
      check('…with "Show mini bosses" still on, a mini drawn (remembered)', minis.on === true && minis.mini === 1, JSON.stringify(minis))
      const title = await settle(
        () => page?.getAttribute(`${ROW}[data-boss="${name}"] ${NOTE}`, 'title') ?? Promise.resolve(null),
        (v) => v?.includes(NOTE_LINE) === true,
        { timeoutMs: 10_000 }
      )
      check('THE NOTE SURVIVED THE RESTART, its first line on the icon', title?.includes(NOTE_LINE) === true, String(title))
      check('…at the Medium size the player chose (remembered)', (await countOf(page, `${ROW}[data-density="medium"]`)) > 0 && (await page.textContent(DENSITY_ON))?.trim() === 'Medium')
      await page.click(TILE, { timeout: 15_000 })
      const medium = await settle(() => countOf(page as Page, `${CARD}[data-density="medium"]`), (n) => n > 0, { timeoutMs: 15_000 })
      check('…and Tile opens on Medium cards too (one size for both views)', medium > 0)
    }
    if (failures.length) await dumpArtifacts(page, 'bosses-board-restart-FAIL')
  } finally {
    await second.close()
  }
}

async function main(): Promise<void> {
  await buildIfStale()
  const userData = makeUserData()
  const log = stageFixture('e2e-telemetry.log')
  try {
    console.log('launch 1: the List view, the detail panel, a note…')
    const first = await launchOnFixture(log, { userData })
    let page: Page | null = null
    let noted: string | null = null
    try {
      page = await mainWindow(first.app)
      await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
      if (!check('the Bosses tab opens', await openBosses(page))) throw new Error('never reached the Bosses tab')
      await stepDefaults(page)
      await stepPanel(page)
      await stepMinis(page)
      // the note before the sizes, so every size draws both note icons (one boss with a note, the rest without)
      noted = await stepNote(page)
      await stepSizes(first.app, page)
      if (failures.length) await dumpArtifacts(page, 'bosses-board-FAIL')
    } finally {
      await first.close()
    }
    if (noted !== null) await launchTwo(log, userData, noted)
  } finally {
    await log.dispose()
    await removeUserData(userData)
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
