/**
 * Headless Electron spec for THE TITLE BAR'S EXPORTS BUTTON (owner, 2026-12-06: "Not on EVERY tab, but i mean, maybe a
 * button to some sort of 'extraction commands' up top?"), and the tracking between exports behind its dot ("it should
 * attempt to track from inventory export to next one, what if someone forgets to run it").
 *
 * With no export: the button carries a dot and its menu lists every /outputfile command the app reads, each with a copy
 * button, the inventory one "not yet run". Then an export is written and a quest item looted after it: the dot comes
 * back with a hover naming the item, and the Plane of Sky tab counts the item (from the log, until the next export).
 * The menu's switch turns the dot off and on again (the per-character ignore). The words are tests/exportsSummary.test.mts; the count, tests/heldExportOnly.test.mts.
 *
 * Run: `npm run test:e2e -- exports-menu`.
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, writeInventoryItems } from './logFixture.mjs'

const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const BUTTON = '[data-testid="exports-button"]'
const DOT = '[data-testid="exports-dot"] .MuiBadge-dot'
const SKIN = 'Azarack Skin'

const dotShown = (page: Page): Promise<boolean> =>
  page.evaluate((sel) => {
    const d = document.querySelector(sel)
    return d !== null && !d.classList.contains('MuiBadge-invisible')
  }, DOT)

const rowText = (page: Page, kind: string): Promise<string> =>
  page.evaluate((k) => document.querySelector(`[data-testid="exports-row-${k}"]`)?.textContent ?? '', kind)

async function main(): Promise<void> {
  buildIfStale()
  const launched = await launchOnFixture('e2e-copy.log')
  let page: Page | null = null
  try {
    page = await mainWindow(launched.app)
    await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
    if (!check('the title bar has the Exports button', await page.waitForSelector(BUTTON, { timeout: 30_000 }).then(() => true, () => false))) throw new Error('no Exports button')
    check('…with a dot while no inventory export exists', await settle(() => dotShown(page as Page), (v) => v, { timeoutMs: 20_000 }))
    await page.click(BUTTON)
    const inv = await settle(() => rowText(page as Page, 'inventory'), (t) => t !== '', { timeoutMs: 15_000 })
    check('the menu lists /outputfile inventory, not yet run, with the windows to open', inv.includes('/outputfile inventory') && inv.includes('not yet run') && inv.includes('Bank'), inv)
    for (const kind of ['spellbook', 'faction', 'achievements']) check(`…and /outputfile ${kind}`, (await rowText(page, kind)).includes(`/outputfile ${kind}`))
    const copies = await page.evaluate(() => document.querySelectorAll('[data-testid^="exports-row-"] [data-testid="copy-view"]').length)
    check('every row has a copy button', copies >= 4, String(copies))
    check('guild and raid, which the app does not read, are not listed', (await rowText(page, 'guild')) === '' && (await rowText(page, 'raid')) === '')
    await page.keyboard.press('Escape')

    writeInventoryItems(launched.log.installDir, ['Bat Wing'])
    const fresh = await settle(() => dotShown(page as Page), (v) => !v, { timeoutMs: 45_000 })
    check('a fresh export with nothing since clears the dot', !fresh)
    launched.log.appendAt(new Date(Date.now() + 2000), `--You have looted an ${SKIN} from Protector of Sky's corpse.--`)
    const after = await settle(() => page!.evaluate((sel) => document.querySelector(sel)?.getAttribute('title') ?? '', BUTTON), (t) => t.includes(SKIN), { timeoutMs: 45_000 })
    check('a quest item looted after the export brings the dot back, named in the hover', after.startsWith('1 item since your inventory export') && after.includes(SKIN), after)
    check('…and the dot shows', await dotShown(page))
    // the per-character off switch (owner: "with an ignore option somehow like that one guy that doesn't like the exclamation mark")
    await page.click(BUTTON)
    await page.waitForSelector('[data-testid="exports-dot-switch"] input', { timeout: 15_000 })
    await page.click('[data-testid="exports-dot-switch"] input')
    await page.keyboard.press('Escape')
    check('the switch in the menu turns the dot off', await settle(() => dotShown(page as Page), (v) => !v, { timeoutMs: 15_000 }).then((v) => !v))
    await page.click(BUTTON)
    await page.click('[data-testid="exports-dot-switch"] input')
    await page.keyboard.press('Escape')
    check('…and back on', await settle(() => dotShown(page as Page), (v) => v, { timeoutMs: 15_000 }))
    if (failures.length) await dumpArtifacts(page, 'exports-menu-FAIL')
  } finally {
    await launched.close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
