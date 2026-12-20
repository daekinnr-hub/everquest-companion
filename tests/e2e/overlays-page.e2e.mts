/**
 * Headless Electron spec for the sidebar's CONFIG → OVERLAYS page (owner, 2026-11-28: "I don't see
 * the overlay as a tab/page in the sidebar under config as a 2ndary location?").
 *
 * WIRING ONLY. Which components the page draws is pinned in tests/overlaysPage.test.mts. This
 * proves what only the real app can: the nav row opens the page, the page's on/off row opens and
 * closes a real overlay window and reads main's push back, the Preferences cards it embeds mount
 * behind the hydration gate, its link lands on Preferences → Combat, the rows sit indented under
 * their headers in a real layout, the title bar's menu still carries its rows and actions, and a star, Favorites
 * only and a folding header work in both (2026-12-17).
 *
 * Run: `npm run test:e2e -- overlays-page` (or node --import tsx this file).
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, overlayWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

const NAV = '[data-testid="nav-overlays"]'
const VIEW = '[data-testid="overlays-view"]'
const LIST = '[data-testid="overlays-page-list"]'
const ROW = '[data-testid="overlays-page-list-xp"]'

const checked = (p: Page, sel: string): Promise<boolean> =>
  p.$eval(`${sel} input[type="checkbox"]`, (el) => (el as HTMLInputElement).checked).catch(() => false)

const padLeft = (p: Page, sel: string): Promise<number> =>
  p.$eval(sel, (el) => parseFloat(getComputedStyle(el).paddingLeft)).catch(() => -1)

async function stepOpenPage(page: Page): Promise<void> {
  await page.waitForSelector(NAV, { timeout: 60_000 })
  await page.click(NAV)
  const mounted = await settle(() => countOf(page, LIST), (n) => n === 1, { timeoutMs: 20_000 })
  check('the Overlays nav row opens the page with the on/off list', mounted === 1 && (await countOf(page, VIEW)) === 1)
  const selected = await page.$eval(NAV, (el) => el.classList.contains('Mui-selected')).catch(() => false)
  check('the nav row reads selected', selected)
  for (const id of ['overlays-page-show', 'overlays-page-look', 'overlays-page-rules']) {
    check(`the ${id} block mounts behind the Preferences gate`, (await countOf(page, `[data-testid="prefs-section-${id}"]`)) === 1)
  }
  for (const id of ['raise', 'reset', 'close-to-tray']) {
    check(`the page carries the ${id} action`, (await countOf(page, `[data-testid="overlays-page-list-${id}"]`)) === 1)
  }
}

async function stepIndent(page: Page): Promise<void> {
  const header = await padLeft(page, '[data-testid="overlays-page-list-group-info"]')
  const row = await padLeft(page, ROW)
  const action = await padLeft(page, '[data-testid="overlays-page-list-raise"]')
  check('a row sits 12px in from its group header', header > 0 && row - header === 12, `${String(header)} / ${String(row)}`)
  check('the action rows stay flush with the headers', action === header, `${String(action)} / ${String(header)}`)
}

async function stepToggle(page: Page, app: Parameters<typeof overlayWindow>[0]): Promise<void> {
  check('the XP overlay starts closed', !(await checked(page, ROW)))
  await page.click(ROW)
  const overlay = await overlayWindow(app, 'xp')
  check('the page row opens a ?kind=xp window', overlay !== null)
  const on = await settle(() => checked(page, ROW), (v) => v, { timeoutMs: 10_000 })
  check("the row ticks from main's push", on)
  await page.click(ROW)
  const off = await settle(() => checked(page, ROW), (v) => !v, { timeoutMs: 10_000 })
  check('a second click closes it again', !off)
}

async function stepTitleMenu(page: Page): Promise<void> {
  await page.click('[aria-label="Floating DPS overlays"]')
  const menu = await settle(() => countOf(page, '[data-testid="overlay-menu-xp"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('the title bar menu still lists the overlays', menu === 1)
  for (const id of ['raise', 'reset', 'close-to-tray']) {
    check(`…and its ${id} row`, (await countOf(page, `[data-testid="overlay-menu-${id}"]`)) === 1)
  }
  await page.keyboard.press('Escape')
  await settle(() => countOf(page, '[data-testid="overlay-menu-xp"]'), (n) => n === 0, { timeoutMs: 10_000 })
}

/**
 * STARS, FAVORITES ONLY AND FOLDS (owner, 2026-12-17: "collapsable headers now for this drop down overlay thing ...
 * favorite an overlay and a option to only show favoriates"; "that same functionality needs to extend to this page").
 * One star list for both; Favorites only and the folds are each place's own.
 */
async function stepFavorites(page: Page): Promise<void> {
  const pressed = (sel: string): Promise<string | null> => page.getAttribute(sel, 'aria-pressed').catch(() => null)
  await page.click('[data-testid="overlays-page-list-star-xp"]')
  check('a star on the page is pressed', (await settle(() => pressed('[data-testid="overlays-page-list-star-xp"]'), (v) => v === 'true', { timeoutMs: 5_000 })) === 'true')
  await page.click('[aria-label="Floating DPS overlays"]')
  await settle(() => countOf(page, '[data-testid="overlay-menu-xp"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('…and the same overlay is starred in the menu', (await pressed('[data-testid="overlay-menu-star-xp"]')) === 'true')
  await page.click('[data-testid="overlay-menu-favorites-only"]')
  const only = await settle(() => countOf(page, '[data-testid="overlay-menu-fight"]'), (n) => n === 0, { timeoutMs: 5_000 })
  check('Favorites only in the menu lists the star and leaves the rest out', only === 0 && (await countOf(page, '[data-testid="overlay-menu-xp"]')) === 1)
  check('…and says how many it leaves out', (await countOf(page, '[data-testid="overlay-menu-hidden"]')) === 1)
  await page.click('[data-testid="overlay-menu-favorites-only"]')
  await page.keyboard.press('Escape')
  await settle(() => countOf(page, '[data-testid="overlay-menu-xp"]'), (n) => n === 0, { timeoutMs: 10_000 })
  check("the page keeps its own Favorites only: every row still listed", (await countOf(page, '[data-testid="overlays-page-list-fight"]')) === 1)
  await page.click('[data-testid="overlays-page-list-group-combat"]')
  const folded = await settle(() => countOf(page, '[data-testid="overlays-page-list-fight"]'), (n) => n === 0, { timeoutMs: 5_000 })
  check('a header folds its rows away', folded === 0 && (await page.getAttribute('[data-testid="overlays-page-list-group-combat"]', 'aria-expanded')) === 'false')
  check('…and still says how many of them are on', /of 5 on|none on/.test(await page.innerText('[data-testid="overlays-page-list-group-combat-on"]')))
  await page.click('[data-testid="overlays-page-list-group-combat"]')
  check('pressed again it opens', (await settle(() => countOf(page, '[data-testid="overlays-page-list-fight"]'), (n) => n === 1, { timeoutMs: 5_000 })) === 1)
  await page.click('[data-testid="overlays-page-list-star-xp"]')
}

async function stepCombatLink(page: Page): Promise<void> {
  await page.click('[data-testid="overlays-page-open-combat"]')
  const landed = await settle(() => countOf(page, '[data-testid="prefs-section-combat"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('the Combat link lands on Preferences → Combat', landed === 1)
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close } = await launchOnFixture('e2e-leveling.log')
  const page = await mainWindow(app)
  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  try {
    await stepOpenPage(page)
    await stepIndent(page)
    await stepToggle(page, app)
    await stepTitleMenu(page)
    await stepFavorites(page)
    await stepCombatLink(page)
    check('no renderer console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'overlays-page')
    await close()
  }
  reportRun()
}

void main()
