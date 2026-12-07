/**
 * Headless Electron spec for THE LOOT TAB'S CURRENCIES SECTION (owner, 2026-12-06: "we add currencies tab to the loot";
 * requirements/loot-currencies.md). A Mote of Major Potential looted in the log stays unknown (spell and gear upgrades
 * spend motes without a line, so the app never counts them from the log); a Wind Rune looted counts from the log; a
 * void mote given counts toward "This week: N of 3". The words are plain (owner, 2026-12-06: "what the heck does looted
 * less handed in mean"): an unknown row says "Unknown", a rune "From your log". A picture dropped on the section is read
 * there ("Image received, processing…", then "Currencies updated: N rows"); the Paste screenshot button with no picture
 * on the clipboard says so; the picture inbox still reads app-wide; the search box narrows; a row opens the item's
 * page. "Total acquired" counts what the log saw come in, a dash where no line tells. The token card: the crawl token's
 * Currencies row and the Overview pills that open the card (tests/reincarnationTokens.test.mts). The rules are tests/currencyWindow.test.mts and tests/currencyShot.test.mts.
 *
 * Run: `npm run test:e2e -- loot-currencies`.
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

const NAV_LOOT = '[data-testid="nav-loot"]'
const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const TAB = '[data-testid="loot-tab-currencies"]'
const VIEW = '[data-testid="currencies-view"]'

/** The row's count cell, its "Total acquired" cell and its whole text. */
function rowOf(page: Page, item: string): Promise<{ count: string; acquired: string; text: string } | null> {
  return page.evaluate((name) => {
    const tr = document.querySelector(`[data-testid="currency-row"][data-item="${name}"]`)
    if (!tr) return null
    // no named helper in here: the bundler wraps one in `__name`, which the page does not have
    return {
      count: (tr.querySelector('[data-testid="currency-count"]')?.textContent ?? '').trim(),
      acquired: (tr.querySelector('[data-testid="currency-acquired"]')?.textContent ?? '').trim(),
      text: tr.textContent ?? ''
    }
  }, item)
}

const SHOTS = join(import.meta.dirname, '..', 'fixtures', 'shots')

/** A picture dropped on the section (a synthetic drop: the section reads its own drops), and the line it shows. */
async function dropTheWindow(page: Page): Promise<void> {
  const b64 = readFileSync(join(SHOTS, 'currency-window-1.png')).toString('base64')
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], 'currency-window-1.png', { type: 'image/png' }))
    document.querySelector('[data-testid="currencies-view"]')?.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  }, b64)
  const status = await settle(() => page.textContent('[data-testid="currency-paste-status"]').catch(() => null), (t) => t?.startsWith('Currencies updated') === true, { timeoutMs: 90_000 })
  check('a picture dropped on the section is read there: "Currencies updated: N rows"', status?.startsWith('Currencies updated') === true, String(status))
  const read = await rowOf(page, 'Mote of Lesser Potential')
  check('…it sets a mote from the screen read', read?.count === '3' && read.text.includes('Screen read'), JSON.stringify(read))
  const zero = await rowOf(page, 'Mote of Infinitesimal Potential')
  check('…a mote the window shows as 1 is 1 now, not unknown', zero?.count === '1', JSON.stringify(zero))
  const meda = await rowOf(page, 'Wind Rune Meda')
  check('…a rune it shows reads the window (11), the ledger after the read on top', meda?.count === '11' && meda.text.includes('Screen read'), JSON.stringify(meda))
  const minor = await rowOf(page, 'Mote of Minor Potential')
  check('…and a row it does not show stays Unknown', minor?.count === 'Unknown', JSON.stringify(minor))
}

/** The picture inbox (a dropped file, read app-wide as a paste): only the rows it shows change. */
async function inboxTheWindow(page: Page, app: Awaited<ReturnType<typeof launchOnFixture>>['app']): Promise<void> {
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  const inbox = join(userData, 'picture-inbox')
  mkdirSync(inbox, { recursive: true })
  copyFileSync(join(SHOTS, 'currency-window-6.png'), join(inbox, 'currency-window-6.png'))
  const minor = await settle(() => rowOf(page, 'Mote of Minor Potential'), (r) => r?.count === '1', { timeoutMs: 90_000 })
  check('a currency window in the picture inbox sets a row the first read did not show', minor?.count === '1' && minor.text.includes('Screen read'), JSON.stringify(minor))
  const neza = await rowOf(page, 'Wind Rune Neza')
  check('…and Neza, which only this picture shows, reads the window now', neza?.count === '13' && neza.text.includes('Screen read'), JSON.stringify(neza))
  const azia = await rowOf(page, 'Wind Rune Azia')
  check('…while Azia, from the first picture only, keeps that read', azia?.count === '7' && azia.text.includes('Screen read'), JSON.stringify(azia))
}

/** The button with only text on the clipboard says there is no picture; the clipboard is put back after. */
async function pasteWithNoPicture(page: Page, app: Awaited<ReturnType<typeof launchOnFixture>>['app']): Promise<void> {
  const before = await app.evaluate(({ clipboard }) => {
    const was = clipboard.readText()
    clipboard.writeText('not a picture')
    return was
  })
  try {
    await page.click('[data-testid="currency-paste"]')
    const status = await settle(() => page.textContent('[data-testid="currency-paste-status"]').catch(() => null), (t) => t?.startsWith('No picture') === true, { timeoutMs: 15_000 })
    check('Paste screenshot with no picture on the clipboard says so', status?.startsWith('No picture on the clipboard') === true, String(status))
  } finally {
    await app.evaluate(({ clipboard }, was) => clipboard.writeText(was), before)
  }
}

/** The search box narrows the table; a row opens the item's page (the drill-down dialog). */
async function searchAndOpen(page: Page): Promise<void> {
  await page.fill('[data-testid="currency-search"]', 'azia')
  const one = await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="currency-row"]').length), (n) => n === 1, { timeoutMs: 10_000 })
  check('the search box narrows the table to the one row', one === 1, String(one))
  await page.click('[data-testid="currency-row"][data-item="Wind Rune Azia"]')
  const dialog = await page.waitForSelector('[role="dialog"]', { timeout: 15_000 }).then((d) => d.textContent(), () => null)
  check('a row opens its item page', dialog?.includes('Azia Wind Rune') === true && dialog.includes('Open in Loot'), String(dialog).slice(0, 120))
  await page.keyboard.press('Escape')
  await page.fill('[data-testid="currency-search"]', '')
}

/**
 * DROP CHANCE (owner, 2026-12-06: "not just times seen, but also drop chance (times killed vs times seen)"): the item
 * page's Dropped by row says the mob's drops of the item against its kills (shared/moteDropTiers.ts; the rule's tests
 * are tests/moteDropTiers.test.mts). One azarack killed, one rune looted from it: "1 of 1 kills", no percent on so few.
 */
async function dropChanceRow(page: Page): Promise<void> {
  await page.fill('[data-testid="currency-search"]', 'heda')
  await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="currency-row"]').length), (n) => n === 1, { timeoutMs: 10_000 })
  await page.click('[data-testid="currency-row"][data-item="Wind Rune Heda"]')
  const dialog = await page.waitForSelector('[role="dialog"]', { timeout: 15_000 }).then(async (d) => {
    return settle(() => d.textContent(), (t) => t?.includes('of 1 kills') === true, { timeoutMs: 30_000 })
  }, () => null)
  check("the item page's Dropped by row gives the mob's drops against its kills", dialog?.includes('1× seen · 1 of 1 kills') === true && !dialog.includes('1 of 1 kills ('), String(dialog).slice(0, 300))
  await page.keyboard.press('Escape')
  await page.fill('[data-testid="currency-search"]', '')
}

/**
 * TOTAL ACQUIRED (owner, 2026-12-06: "Add total looted or acquired if we can calculate from log, if not leave it with a
 * dash"): every one the log shows coming in, a mote's stack included, even while its count is Unknown.
 */
async function totalAcquired(page: Page): Promise<void> {
  const mote = await rowOf(page, 'Mote of Major Potential')
  check("Total acquired counts a mote's looted stack while its count stays Unknown", mote !== null && mote.count === 'Unknown' && Number(mote.acquired) >= 12, JSON.stringify(mote))
  const rune = await rowOf(page, 'Wind Rune Heda')
  check("…a rune's loot", rune !== null && Number(rune.acquired) >= 1, JSON.stringify(rune))
  const vm = await rowOf(page, 'Void-Touched Potential')
  check("…the void mote's given lines", vm !== null && Number(vm.acquired) >= 1, JSON.stringify(vm))
  const recl = await rowOf(page, 'Token of Reclamation')
  check('…and a dash where no line tells how it is earned', recl?.acquired === '-', JSON.stringify(recl))
}

/**
 * THE TOKEN CARD (owner, 2026-12-06, on the mockup: "M1. Maybe B and C?"): the Currencies token row says the crawl token
 * is held and this week's crawl was wasted (C), and the Overview's zone strip has the pills that open the card (B). Here
 * no export is loaded, so the game's own refusal line is what says the token is held.
 */
async function tokenCard(page: Page): Promise<void> {
  const dc = await settle(() => rowOf(page, 'Dungeon Crawlers Reincarnation Token'), (r) => r?.text.includes('Held') === true, { timeoutMs: 45_000 })
  check('the crawl token row says it is held and the crawl was wasted (layout C)', dc?.text.includes('Held: 1 crawl this week wasted') === true, JSON.stringify(dc))
  await page.click(NAV_OVERVIEW, { timeout: 30_000 })
  const pill = await settle(() => page.textContent('[data-testid="token-pill-crawl"]').catch(() => null), (t) => t !== null, { timeoutMs: 30_000 })
  check('the Overview strip has the crawl pill, saying the token is held (layout B)', pill?.includes('token held') === true, String(pill))
  const vpill = await page.textContent('[data-testid="token-pill-void"]').catch(() => null)
  check('…and the void pill, counting this week', /Void [1-3]\/3/.test(String(vpill)), String(vpill))
  await page.click('[data-testid="token-pill-crawl"]')
  const card = await page.waitForSelector('[data-testid="token-card"]', { timeout: 15_000 }).then((c) => c.textContent(), () => null)
  check('a pill opens the token card with the game-backed warning', card?.includes('use it to start earning the next') === true && !/Dec 8/.test(card), String(card).slice(0, 200))
  await page.keyboard.press('Escape')
  await page.click(NAV_LOOT, { timeout: 30_000 })
  await page.click(TAB, { timeout: 30_000 })
  await page.waitForSelector(VIEW, { timeout: 30_000 })
}

async function main(): Promise<void> {
  buildIfStale()
  const launched = await launchOnFixture('e2e-copy.log')
  let page: Page | null = null
  try {
    page = await mainWindow(launched.app)
    await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
    launched.log.appendAt(
      new Date(),
      "You looted 12 Mote of Major Potential from Reward Chest and stored it in your currency",
      'You have slain an azarack!',
      "You looted a Wind Rune Heda from an azarack's corpse and stored it in your currency",
      'You have been given: Void-Touched Potential',
      'You have completed the Dungeon Crawl and earned reward loot!',
      'You were unable to receive the task for a new Dungeon Crawlers Reincarnation Token because you already have a token.'
    )
    await page.click(NAV_LOOT, { timeout: 30_000 })
    await page.click(TAB, { timeout: 30_000 })
    check('the Currencies section opens', await page.waitForSelector(VIEW, { timeout: 30_000 }).then(() => true, () => false))
    const head = await page.textContent(VIEW)
    check('the header is short: "All currencies and tokens", and how to fill it in', head?.includes('All currencies and tokens') === true && head.includes('paste them here') && !head.includes('without a log line'), String(head).slice(0, 200))
    const rune = await settle(() => rowOf(page as Page, 'Wind Rune Heda'), (r) => r !== null && r.count !== '0', { timeoutMs: 45_000 })
    check('a Wind Rune counts from the log, in plain words', rune?.count !== undefined && Number(rune.count) >= 1 && rune.text.includes('From your log') && !rune.text.includes('looted less'), JSON.stringify(rune))
    const mote = await rowOf(page, 'Mote of Major Potential')
    check('a Mote of Major Potential looted stays Unknown, never a log count', mote?.count === 'Unknown', JSON.stringify(mote))
    const shown = await page.evaluate(() => document.querySelectorAll('[data-testid="currency-row"]').length)
    check('every window row and token is listed (37 + 7)', shown === 44, String(shown))
    const vm = await settle(() => rowOf(page as Page, 'Void-Touched Potential'), (r) => r !== null && /This week: [1-3] of 3/.test(r.text), { timeoutMs: 45_000 })
    check('a void mote given today counts toward this week', vm !== null && /This week: [1-3] of 3/.test(vm.text), JSON.stringify(vm))
    await totalAcquired(page)
    await tokenCard(page)
    await dropTheWindow(page)
    await inboxTheWindow(page, launched.app)
    await pasteWithNoPicture(page, launched.app)
    await searchAndOpen(page)
    await dropChanceRow(page)
    await page.screenshot({ path: 'test-results/loot-currencies.png' })
    if (failures.length) await dumpArtifacts(page, 'loot-currencies-FAIL')
  } finally {
    await launched.close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
