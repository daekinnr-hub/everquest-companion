/**
 * Headless Electron spec for THE LOOT TAB'S CURRENCIES SECTION (owner, 2026-12-06: "we add currencies tab to the loot";
 * requirements/loot-currencies.md). A Mote of Major Potential looted in the log stays unknown (spell and gear upgrades
 * spend motes without a line, so the app never counts them from the log); a Wind Rune looted counts from the log; a
 * void mote given counts toward "This week: N of 3". The rules are tests/currencyWindow.test.mts.
 *
 * Run: `npm run test:e2e -- loot-currencies`.
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

const NAV_LOOT = '[data-testid="nav-loot"]'
const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const TAB = '[data-testid="loot-tab-currencies"]'
const VIEW = '[data-testid="currencies-view"]'

/** The row's count cell and its whole text. */
function rowOf(page: Page, item: string): Promise<{ count: string; text: string } | null> {
  return page.evaluate((name) => {
    const tr = document.querySelector(`[data-testid="currency-row"][data-item="${name}"]`)
    if (!tr) return null
    return { count: (tr.querySelector('[data-testid="currency-count"]')?.textContent ?? '').trim(), text: tr.textContent ?? '' }
  }, item)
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
      "You looted a Wind Rune Heda from an azarack's corpse and stored it in your currency",
      'You have been given: Void-Touched Potential'
    )
    await page.click(NAV_LOOT, { timeout: 30_000 })
    await page.click(TAB, { timeout: 30_000 })
    check('the Currencies section opens', await page.waitForSelector(VIEW, { timeout: 30_000 }).then(() => true, () => false))
    const rune = await settle(() => rowOf(page as Page, 'Wind Rune Heda'), (r) => r !== null && r.count !== '0', { timeoutMs: 45_000 })
    check('a Wind Rune counts from the log', rune?.count !== undefined && Number(rune.count) >= 1 && rune.text.includes('looted less handed in'), JSON.stringify(rune))
    const mote = await rowOf(page, 'Mote of Major Potential')
    check('a Mote of Major Potential looted stays unknown, never a log count', mote?.count === '?' && mote.text.includes('Unknown'), JSON.stringify(mote))
    const shown = await page.evaluate(() => document.querySelectorAll('[data-testid="currency-row"]').length)
    check('every window row and token is listed (37 + 7)', shown === 44, String(shown))
    const vm = await settle(() => rowOf(page as Page, 'Void-Touched Potential'), (r) => r !== null && /This week: [1-3] of 3/.test(r.text), { timeoutMs: 45_000 })
    check('a void mote given today counts toward this week', vm !== null && /This week: [1-3] of 3/.test(vm.text), JSON.stringify(vm))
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
