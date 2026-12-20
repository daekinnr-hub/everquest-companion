/**
 * Headless Electron spec for THE TITLE BAR'S EXPORTS BUTTON (owner, 2026-12-06: "Not on EVERY tab, but i mean, maybe a
 * button to some sort of 'extraction commands' up top?"), and the tracking between exports behind its dot ("it should
 * attempt to track from inventory export to next one, what if someone forgets to run it").
 *
 * With no export: the button carries a dot and its menu lists every /outputfile command the app reads, each with a copy
 * button, the inventory one "not yet run". Then an export is written and a quest item looted after it: the dot comes
 * back with a hover naming the item, and the Plane of Sky tab counts the item (from the log, until the next export).
 * The menu's switch turns the dot off and on again (the per-character ignore). The words are tests/exportsSummary.test.mts; the count, tests/heldExportOnly.test.mts.
 * Last, "Add as in-game buttons" (owner, 2026-12-07: "2 macro's the users can add in"): it opens the Macros tab on the
 * character's loadout with the two built-in macros offered, puts them on the first free buttons, and Review and send
 * lists both. Nothing is sent (the send refuses while any EverQuest runs on this PC); the macros are
 * tests/macroBuiltIns.test.mts.
 * Then the library beside the buttons (owner, 2026-12-07, "build the macro drag and search stuff"): a click on an empty
 * button opens a search on it, typing and Enter put Assist there as one more change, and Undo takes it back; the
 * library's own search finds a built-in by its command; a row dragged onto a used button asks Replace or Swap, and Swap
 * trades the two buttons. The placing rules are tests/macroShelf.test.mts.
 *
 * Run: `npm run test:e2e -- exports-menu`.
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, writeInventoryItems } from './logFixture.mjs'
import { writeCharacterFile } from './spellSetsFixture.mjs'

const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const BUTTON = '[data-testid="exports-button"]'
const DOT = '[data-testid="exports-dot"] .MuiBadge-dot'
const SKIN = 'Azarack Skin'

const dotShown = (page: Page): Promise<boolean> =>
  page.evaluate((sel) => {
    const d = document.querySelector(sel)
    return d !== null && !d.classList.contains('MuiBadge-invisible')
  }, DOT)

const gameStatus = (page: Page): Promise<string> => page.evaluate(() => document.querySelector('[data-testid="macro-game-status"]')?.textContent ?? '')

const slotText = (page: Page, i: number): Promise<string> => page.evaluate((n) => document.querySelectorAll('[data-testid="macro-slot"]')[n]?.textContent ?? '', i)

/** Waits for the bottom bar's count to start with `prefix`; true when it did. */
const changesAre = (page: Page, prefix: string): Promise<boolean> => settle(() => gameStatus(page), (t) => t.startsWith(prefix), { timeoutMs: 15_000 }).then((t) => t.startsWith(prefix))

/** The library beside the buttons: search on an empty button, the shelf's search, and a drag onto a used button. Sends nothing. */
async function shelfAndSearch(page: Page): Promise<void> {
  const slots = page.locator('[data-testid="macro-slot"]')
  await slots.nth(3).click()
  const opened = await page.waitForSelector('[data-testid="macro-button-search-input"]', { timeout: 15_000 }).then(() => true, () => false)
  const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '')
  check('a click on an empty button opens a search on it, with the focus in its box', opened && focused === 'macro-button-search-input', focused)
  await page.keyboard.type('assist')
  const rows = await settle(() => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="macro-button-search-row"]'), (r) => r.textContent ?? '')), (r) => r.length === 1, { timeoutMs: 10_000 })
  check('…typing narrows it to the matching macro', rows.length === 1 && rows[0].includes('Assist'), rows.join(' | '))
  await page.keyboard.press('Enter')
  check('…Enter puts it on the button, one more change on the bar', await changesAre(page, '3 changes'))
  check('…on button 4', (await slotText(page, 3)).includes('Assist'), await slotText(page, 3))
  check('…and the search closes', (await page.$('[data-testid="macro-button-search"]')) === null)
  await page.click('[data-testid="macro-undo"]')
  check('Undo takes the placement back', await changesAre(page, '2 changes'))
  await slots.nth(4).click()
  await page.waitForSelector('[data-testid="macro-button-search-input"]', { timeout: 15_000 })
  await page.keyboard.press('Escape')
  check('Escape closes the search and places nothing', await settle(() => page.$('[data-testid="macro-button-search"]').then((el) => el === null), (gone) => gone, { timeoutMs: 10_000 }))

  await page.fill('[data-testid="macro-shelf-search"]', 'outputfile')
  const shelf = await settle(() => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="macro-shelf-row"]'), (r) => r.textContent ?? '')), (r) => r.length === 1, { timeoutMs: 10_000 })
  check('the library beside the buttons finds a built-in by its command, listed once', shelf.length === 1 && shelf[0].includes('Export Inv'), shelf.join(' | '))
  // The drag is dispatched in the page with one DataTransfer: playwright's own drag does not reach Electron's hidden
  // window, and these are the events (and the data) the browser itself would send.
  const lit = await page.evaluate(() => {
    const row = document.querySelector('[data-testid="macro-shelf-row"]')
    const target = document.querySelector('[data-testid="macro-slot"]')
    if (row === null || target === null) return 'no row or button'
    const dataTransfer = new DataTransfer()
    row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }))
    target.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer }))
    const taken = !target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }))
    return taken ? 'taken' : 'refused'
  })
  check('a library row dragged over a used button is taken there', lit === 'taken', lit)
  check('…and the button lights up', await settle(() => page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="macro-slot"]') as Element).borderWidth), (w) => w === '2px', { timeoutMs: 5000 }).then((w) => w === '2px'))
  await page.evaluate(() => {
    const row = document.querySelector('[data-testid="macro-shelf-row"]')
    const target = document.querySelector('[data-testid="macro-slot"]')
    const dataTransfer = new DataTransfer()
    row?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }))
    target?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
    row?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer }))
  })
  const asked = await page.waitForSelector('[data-testid="macro-drop-swap"]', { timeout: 10_000 }).then(() => true, () => false)
  check('a row dragged onto a used button asks Replace or Swap', asked)
  if (!asked) return
  await page.click('[data-testid="macro-drop-swap"]')
  const swapped = await settle(() => Promise.all([slotText(page, 0), slotText(page, 1)]), ([a, b]) => a.includes('Export Inv') && b.includes('Assist'), { timeoutMs: 10_000 })
  check('…Swap trades the two buttons (Export Inv was on button 2)', swapped[0].includes('Export Inv') && swapped[1].includes('Assist'), swapped.join(' | '))
  await page.click('[data-testid="macro-undo"]')
  check('…and Undo puts them back', await settle(() => slotText(page, 0), (t) => t.includes('Assist'), { timeoutMs: 10_000 }).then((t) => t.includes('Assist')))
}

const rowText = (page: Page, kind: string): Promise<string> =>
  page.evaluate((k) => document.querySelector(`[data-testid="exports-row-${k}"]`)?.textContent ?? '', kind)

/** "Add as in-game buttons": the Macros tab, this character's loadout, the two built-ins offered there. Sends nothing. */
async function addAsButtons(page: Page, installDir: string): Promise<void> {
  writeCharacterFile(installDir)
  await page.click(BUTTON)
  await page.waitForSelector('[data-testid="exports-add-buttons"]', { timeout: 15_000 })
  await page.click('[data-testid="exports-add-buttons"]')
  const offer = await page.waitForSelector('[data-testid="macro-built-ins-status"]', { timeout: 30_000 }).then(
    (el) => el.textContent(),
    () => null
  )
  check('Add as in-game buttons opens the Macros tab with both built-ins offered on the first free buttons (the file has Assist on page 2, button 1)', offer?.includes('Export Inv on page 2, button 2') === true && offer.includes('Pet & AA on page 2, button 3'), offer ?? 'no offer')
  await page.click('[data-testid="macro-built-ins-put"]')
  check('…Put on first free buttons puts them there', await settle(() => page.evaluate(() => document.querySelector('[data-testid="macro-game-status"]')?.textContent ?? ''), (t) => t.startsWith('2 changes'), { timeoutMs: 15_000 }).then((t) => t.startsWith('2 changes')))
  await page.click('[data-testid="macro-file-send"]')
  const review = await settle(() => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="macro-diff-row"]'), (r) => r.textContent ?? '')), (rows) => rows.length >= 2, { timeoutMs: 15_000 })
  check('…and Review and send lists both, new', review.length === 2 && review[0].includes('Export Inv') && review[1].includes('Pet & AA') && review.every((r) => r.includes('new')), review.join(' | '))
  await page.click('[data-testid="macro-send-cancel"]')
  await shelfAndSearch(page)
  await page.click('[data-testid="macros-tab-library"]')
  check('the Library lists them under Built-in, now in the library', await settle(() => page.evaluate(() => document.querySelector('[data-testid="macro-built-in-add-export-inv"]')?.textContent ?? ''), (t) => t === 'Open', { timeoutMs: 15_000 }).then((t) => t === 'Open'))
}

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
    await addAsButtons(page, launched.log.installDir)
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
