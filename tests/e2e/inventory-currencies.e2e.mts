/**
 * Headless Electron spec for THE INVENTORY TAB'S CURRENCIES (owner, 2026-12-06: "we add currencies tab to the loot";
 * moved to the Inventory tab 2026-12-17: "maybe loot currencies should move to inventory and incorporated into that ?";
 * requirements/loot-currencies.md, inventory.md). Inventory > Currencies lists every item of the game's currency window
 * and the tokens. Before any read of the window, a mote says how to make one ("Not read", and the prompt beside its
 * name: "if we have NONE Of the currency information ... on those rows say 'take sreenshot of currendcies tab and paste
 * here, or click the picture icon on event log'"). A Mote of Major Potential looted in the log stays unknown (spell and
 * gear upgrades spend motes without a line, so the app never counts them from the log); a Wind Rune looted counts from
 * the log; a void mote given and a Kunark raid task done (which prints no given line) both count toward "Raid tasks this
 * week: N of 3". A picture dropped on the tab with Currencies pressed is read there ("Image received, processing…", then
 * "Currencies updated: N rows"), and the rows it did not see say "Unknown" from then on; the Paste screenshot button with
 * no picture on the clipboard says so; the picture inbox still reads app-wide; the search box narrows; a row opens the
 * item's page. "Total acquired" (a column of the picker) counts what the log saw come in, a dash where no line tells. The
 * token card: the crawl token's row and the Overview pills that open the card (tests/reincarnationTokens.test.mts). An
 * item page's "Inventory > Currencies" opens the tab on Currencies; the Loot tab has no Currencies section. The rules are
 * tests/currencyPlace.test.mts, tests/currencyWindow.test.mts and tests/currencyShot.test.mts.
 *
 * Run: `npm run test:e2e -- inventory-currencies`. `EQ_E2E_SHOTS=<folder>` takes pictures at 1100 px.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

const at = (id: string): string => `[data-testid="${id}"]`
const NAV_LOOT = at('nav-loot')
const NAV_OVERVIEW = at('nav-overview')
const NAV_INVENTORY = at('nav-inventory')
const PLACE = at('inventory-place-Currencies')
const ROW = '[data-testid="inventory-row"][data-lane="Currencies"]'
const SEARCH = at('inventory-search')

/** Every window row and token (37 + 8). */
const CURRENCY_ROWS = 45

let APP: ElectronApplication | null = null

/** A picture of the hidden window at 1100 px wide (docs/community/agent/WORKFLOW.md, "Screenshots of the hidden app"). */
async function shoot(p: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '' || APP === null) return
  try {
    const win = await APP.browserWindow(p)
    const b64 = await win.evaluate(async (w) => {
      w.setContentSize(1100, 760)
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      for (const ms of [300, 300]) {
        w.webContents.invalidate()
        await w.webContents.capturePage(rect, { stayHidden: true })
        await new Promise((r) => setTimeout(r, ms))
      }
      w.webContents.invalidate()
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (e) {
    console.log(`shot ${name} failed: ${String(e)}`)
  }
}

interface Row {
  count: string
  acquired: string
  note: string
  text: string
  /** the Used for cell's drawn words, its hover, and how many tags it wears */
  use: string
  useTitle: string
  tags: number
}

/** The row's count, its "Total acquired" cell, its note and its whole text; null when it is not drawn. */
function readRow(page: Page, item: string): Promise<Row | null> {
  // eslint-disable-next-line complexity -- one page body: no named helper may be split out of it (below)
  return page.evaluate((name) => {
    const cell = document.querySelector(`[data-testid="currency-count"][data-item="${name}"]`)
    const tr = cell?.closest('tr')
    const use = tr?.querySelector('[data-testid="inventory-use"]')
    if (!cell || !tr || !use) return null
    // no named helper in here: the bundler wraps one in `__name`, which the page does not have
    return {
      count: (cell.textContent ?? '').trim(),
      acquired: (tr.querySelector('[data-testid="currency-acquired"]')?.textContent ?? '').trim(),
      note: (tr.querySelector('[data-testid="currency-note"]')?.textContent ?? '').trim(),
      text: tr.textContent ?? '',
      use: (use.textContent ?? '').trim(),
      useTitle: use.getAttribute('title') ?? '',
      tags: use.querySelectorAll('.MuiChip-root').length
    }
  }, item)
}

/** The list is windowed: the search narrows it to the row, which is then drawn whatever its place in the list. */
async function rowOf(page: Page, item: string): Promise<Row | null> {
  await page.fill(SEARCH, item)
  const got = await settle(() => readRow(page, item), (r) => r !== null, { timeoutMs: 10_000 })
  await page.fill(SEARCH, '')
  return got
}

const rowCount = (page: Page): Promise<number> => page.evaluate((sel) => document.querySelectorAll(sel).length, ROW)

/** Inventory with Currencies pressed. */
async function openCurrencies(page: Page): Promise<boolean> {
  await page.click(NAV_INVENTORY, { timeout: 30_000 })
  if (!(await page.waitForSelector(PLACE, { timeout: 30_000 }).then(() => true, () => false))) return false
  if ((await page.getAttribute(PLACE, 'aria-pressed')) !== 'true') await page.click(PLACE)
  return page.waitForSelector(at('currency-paste-bar'), { timeout: 15_000 }).then(() => true, () => false)
}

/** "Total acquired" and "From" are columns of the picker, off by default. */
async function showCurrencyColumns(page: Page): Promise<void> {
  check('Total acquired and From are off by default', (await countOf(page, at('inventory-sort-acquired'))) === 0 && (await countOf(page, at('inventory-sort-from'))) === 0)
  await page.click(at('inventory-columns-toggle'))
  await page.click(at('inventory-columns-option-acquired'))
  await page.click(at('inventory-columns-option-from'))
  await page.keyboard.press('Escape')
  check('…the picker draws them', (await countOf(page, at('inventory-sort-acquired'))) === 1 && (await countOf(page, at('inventory-sort-from'))) === 1)
}

/** Before any read of the currency window: the rows only a read can fill say how to make one. */
async function neverRead(page: Page): Promise<void> {
  const mote = await rowOf(page, 'Mote of Major Potential')
  check('never read: a mote says "Not read" and to paste a screenshot', mote?.count === 'Not read' && mote.note === 'Paste a screenshot of your Currencies tab', JSON.stringify(mote))
  const hint = (await page.textContent(at('currency-paste-hint')).catch(() => null)) ?? ''
  check('…and the line over the table says how: paste here, or the Event Log overlay\'s camera', /screenshot of your Currencies tab and paste it here/.test(hint) && /camera on the Event Log overlay/.test(hint), hint)
  const token = await rowOf(page, 'Token of Reincarnation')
  check('…a token (from the export) does not', token !== null && token.count === 'Unknown' && token.note === '', JSON.stringify(token))
  await page.fill(SEARCH, 'potential')
  await shoot(page, '1-currencies-never-read')
  await page.fill(SEARCH, '')
}

/** A picture dropped on the tab (a synthetic drop: the paste bar reads drops while Currencies is pressed). */
async function dropTheWindow(page: Page): Promise<void> {
  const b64 = readFileSync(join(SHOTS, 'currency-window-1.png')).toString('base64')
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], 'currency-window-1.png', { type: 'image/png' }))
    document.querySelector('[data-testid="currency-paste-bar"]')?.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  }, b64)
  const status = await settle(() => page.textContent(at('currency-paste-status')).catch(() => null), (t) => t?.startsWith('Currencies updated') === true, { timeoutMs: 90_000 })
  check('a picture dropped on the tab is read there: "Currencies updated: N rows"', status?.startsWith('Currencies updated') === true, String(status))
  const read = await rowOf(page, 'Mote of Lesser Potential')
  check('…it sets a mote from the screen read', read?.count === '3' && read.text.includes('Screen read'), JSON.stringify(read))
  const zero = await rowOf(page, 'Mote of Infinitesimal Potential')
  check('…a mote the window shows as 1 is 1 now, not unknown', zero?.count === '1', JSON.stringify(zero))
  const meda = await rowOf(page, 'Wind Rune Meda')
  check('…a rune it shows reads the window (11), the ledger after the read on top', meda?.count === '11' && meda.text.includes('Screen read'), JSON.stringify(meda))
  const minor = await rowOf(page, 'Mote of Minor Potential')
  check('…and a row it does not show says Unknown, the prompt gone', minor?.count === 'Unknown' && minor.note === '', JSON.stringify(minor))
  await page.fill(SEARCH, 'potential')
  await shoot(page, '2-currencies-read')
  await page.fill(SEARCH, '')
}

const SHOTS = join(import.meta.dirname, '..', 'fixtures', 'shots')

/** The picture inbox (a dropped file, read app-wide as a paste): only the rows it shows change. */
async function inboxTheWindow(page: Page, app: ElectronApplication): Promise<void> {
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  const inbox = join(userData, 'picture-inbox')
  mkdirSync(inbox, { recursive: true })
  copyFileSync(join(SHOTS, 'currency-window-6.png'), join(inbox, 'currency-window-6.png'))
  await page.fill(SEARCH, 'Mote of Minor Potential')
  const minor = await settle(() => readRow(page, 'Mote of Minor Potential'), (r) => r?.count === '1', { timeoutMs: 90_000 })
  await page.fill(SEARCH, '')
  check('a currency window in the picture inbox sets a row the first read did not show', minor?.count === '1' && minor.text.includes('Screen read'), JSON.stringify(minor))
  const neza = await rowOf(page, 'Wind Rune Neza')
  check('…and Neza, which only this picture shows, reads the window now', neza?.count === '13' && neza.text.includes('Screen read'), JSON.stringify(neza))
  const azia = await rowOf(page, 'Wind Rune Azia')
  check('…while Azia, from the first picture only, keeps that read', azia?.count === '7' && azia.text.includes('Screen read'), JSON.stringify(azia))
}

/** The button with only text on the clipboard says there is no picture; the clipboard is put back after. */
async function pasteWithNoPicture(page: Page, app: ElectronApplication): Promise<void> {
  const before = await app.evaluate(({ clipboard }) => {
    const was = clipboard.readText()
    clipboard.writeText('not a picture')
    return was
  })
  try {
    await page.click(at('currency-paste'))
    const status = await settle(() => page.textContent(at('currency-paste-status')).catch(() => null), (t) => t?.startsWith('No picture') === true, { timeoutMs: 15_000 })
    check('Paste screenshot with no picture on the clipboard says so', status?.startsWith('No picture on the clipboard') === true, String(status))
  } finally {
    await app.evaluate(({ clipboard }, was) => clipboard.writeText(was), before)
  }
}

/** The search box narrows the table; a row opens the item's page, its drop chance there; Back returns to Currencies. */
async function searchAndOpen(page: Page): Promise<void> {
  await page.fill(SEARCH, 'heda')
  const one = await settle(() => rowCount(page), (n) => n === 1, { timeoutMs: 10_000 })
  check('the search box narrows the table to the one row', one === 1, String(one))
  await page.click(ROW)
  const title = await page.waitForSelector(at('loot-detail-title'), { timeout: 15_000 }).then((e) => e.textContent(), () => null)
  check('a row opens its item page', title?.includes('Heda') === true, String(title))
  // DROP CHANCE (owner, 2026-12-06: "not just times seen, but also drop chance (times killed vs times seen)"): one
  // azarack killed, one rune looted from it: "1 of 1 kill", no percent on so few (tests/moteDropTiers.test.mts).
  const body = await settle(() => page.textContent('body'), (t) => t?.includes('of 1 kill') === true, { timeoutMs: 30_000 })
  check("the item page's Who drops it row gives the mob's drops against its kills", body?.includes('once 1 of 1 kill') === true && !body.includes('% of 1 kill'), '')
  await page.click(at('loot-back'))
  check('Back returns to Currencies', await page.waitForSelector(at('currency-paste-bar'), { timeout: 15_000 }).then(() => true, () => false))
  await page.fill(SEARCH, '')
}

/**
 * TOTAL ACQUIRED (owner, 2026-12-06: "Add total looted or acquired if we can calculate from log, if not leave it with a
 * dash"): every one the log shows coming in, a mote's stack included, even while its count is unknown.
 */
async function totalAcquired(page: Page): Promise<void> {
  const mote = await rowOf(page, 'Mote of Major Potential')
  check("Total acquired counts a mote's looted stack while its count stays unknown", mote !== null && mote.count === 'Not read' && Number(mote.acquired) >= 12, JSON.stringify(mote))
  const rune = await rowOf(page, 'Wind Rune Heda')
  check("…a rune's loot", rune !== null && Number(rune.acquired) >= 1, JSON.stringify(rune))
  const vm = await rowOf(page, 'Void-Touched Potential')
  check("…the void mote's given lines", vm !== null && /^at least [1-9]/.test(vm.acquired), JSON.stringify(vm))
  const recl = await rowOf(page, 'Token of Reclamation')
  check('…and a dash where no line tells how it is earned', recl?.acquired === '-', JSON.stringify(recl))
}

/**
 * THE TOKEN CARD (owner, 2026-12-06, on the mockup: "M1. Maybe B and C?"): the token row says the crawl token is held and
 * this week's crawl was wasted (C), and the Overview's zone strip has the pills that open the card (B). Here no export is
 * loaded, so the game's own refusal line is what says the token is held.
 */
async function tokenCard(page: Page): Promise<void> {
  await page.fill(SEARCH, 'Dungeon Crawlers')
  const dc = await settle(() => readRow(page, 'Dungeon Crawlers Reincarnation Token'), (r) => r?.text.includes('Held') === true, { timeoutMs: 45_000 })
  await page.fill(SEARCH, '')
  check('the crawl token row says it is held and the crawl was wasted (layout C)', dc?.text.includes('Held: 1 crawl this week wasted') === true, JSON.stringify(dc))
  await page.click(NAV_OVERVIEW, { timeout: 30_000 })
  const pill = await settle(() => page.textContent(at('token-pill-crawl')).catch(() => null), (t) => t !== null, { timeoutMs: 30_000 })
  check('the Overview strip has the crawl pill, saying the token is held (layout B)', pill?.includes('token held') === true, String(pill))
  const vpill = await page.textContent(at('token-pill-void')).catch(() => null)
  check('…and the void pill, counting this week', /Void 2\/3/.test(String(vpill)), String(vpill))
  await page.click(at('token-pill-crawl'))
  const card = await page.waitForSelector(at('token-card'), { timeout: 15_000 }).then((c) => c.textContent(), () => null)
  check('a pill opens the token card with the game-backed warning', card?.includes('use it to start earning the next') === true && card.includes('2 of 3 raid tasks this week') && !/Dec 8/.test(card), String(card).slice(0, 200))
  await page.keyboard.press('Escape')
  await page.click(NAV_INVENTORY, { timeout: 30_000 })
  check('the Inventory tab comes back on Currencies', await page.waitForSelector(at('currency-paste-bar'), { timeout: 30_000 }).then(() => true, () => false))
}

/** The Loot tab's Currencies section is one line and one link that opens Inventory > Currencies, Back returning to
 *  it (owner, 2026-12-17: "put the currencies tab back and just say the 'moved to inventory' style link thing"); an
 *  item page's "Inventory > Currencies" opens the tab on it too. */
async function lootDoors(page: Page): Promise<void> {
  await page.click(PLACE) // let go: the door must press it again
  await page.click(NAV_LOOT, { timeout: 30_000 })
  await page.click(at('loot-tab-currencies'), { timeout: 30_000 })
  const moved = await page.waitForSelector(at('loot-currencies-moved'), { timeout: 15_000 }).then((e) => e.textContent(), () => null)
  check('the Loot tab has its Currencies section, saying it moved to the Inventory tab', moved?.includes('moved to the Inventory tab') === true && (await countOf(page, at('loot-tab-motes'))) === 1, String(moved))
  await shoot(page, '3-loot-currencies-moved')
  await page.click(at('loot-currencies-open'))
  check('…its link opens the Inventory tab with Currencies pressed', await page.waitForSelector(at('currency-paste-bar'), { timeout: 15_000 }).then(() => true, () => false))
  await page.click(at('inventory-back'), { timeout: 15_000 })
  check('…and Back returns to Loot > Currencies', await page.waitForSelector(at('loot-currencies-moved'), { timeout: 15_000 }).then(() => true, () => false))
  await page.click(NAV_INVENTORY, { timeout: 30_000 })
  await page.click(PLACE) // let go again for the item page's door
  await page.fill(SEARCH, 'Mote of Major Potential')
  await settle(() => readRow(page, 'Mote of Major Potential'), (r) => r !== null, { timeoutMs: 10_000 })
  await page.click(ROW)
  const link = await page.waitForSelector(at('item-held-currencies'), { timeout: 15_000 }).then(() => true, () => false)
  check("a currency's item page links to Inventory > Currencies", link)
  if (!link) return
  await page.click(at('item-held-currencies'))
  check('…and it opens the Inventory tab with Currencies pressed', await page.waitForSelector(at('currency-paste-bar'), { timeout: 15_000 }).then(() => true, () => false))
  check('…with a way back', ((await page.textContent(at('inventory-back')).catch(() => '')) ?? '').toLowerCase().includes('back'))
}

async function main(): Promise<void> {
  buildIfStale()
  const launched = await launchOnFixture('e2e-copy.log')
  APP = launched.app
  let page: Page | null = null
  try {
    page = await mainWindow(launched.app)
    await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
    // a minute before the given line: one in the same second would be that task's own, and count once
    launched.log.appendAt(
      new Date(Date.now() - 60_000),
      "You have been assigned the task 'Fragment of the Void - Trakanon - Weekly'.",
      "Your task 'Fragment of the Void - Trakanon - Weekly' has been updated."
    )
    launched.log.appendAt(
      new Date(),
      'You looted 12 Mote of Major Potential from Reward Chest and stored it in your currency',
      'You have slain an azarack!',
      "You looted a Wind Rune Heda from an azarack's corpse and stored it in your currency",
      'You have been given: Void-Touched Potential',
      'You have completed the Dungeon Crawl and earned reward loot!',
      'You were unable to receive the task for a new Dungeon Crawlers Reincarnation Token because you already have a token.'
    )
    check('Inventory > Currencies opens, with its paste button', await openCurrencies(page))
    const shown = await settle(() => page!.textContent(at('inventory-count')), (t) => t === `${String(CURRENCY_ROWS)} of ${String(CURRENCY_ROWS)}`, { timeoutMs: 30_000 })
    check('every window row and token is listed (37 + 8), counted in Everywhere too', shown === `${String(CURRENCY_ROWS)} of ${String(CURRENCY_ROWS)}`, String(shown))
    const rune = await rowOf(page, 'Wind Rune Heda')
    check('a Wind Rune counts from the log', rune?.count !== undefined && Number(rune.count) >= 1, JSON.stringify(rune))
    await neverRead(page)
    await showCurrencyColumns(page)
    const ruled = await rowOf(page, 'Wind Rune Heda')
    check('…in plain words', ruled?.text.includes('From your log') === true && !ruled.text.includes('looted less'), JSON.stringify(ruled))
    const motes = await rowOf(page, 'Mote of Lesser Potential')
    // its words beside its tags were cut ("quest Spell a...", owner 2026-12-17: "things are cut off"): with a tag they are
    // the cell's hover; with none they are the cell
    const said = motes !== null && (motes.tags > 0 ? motes.useTitle === 'Spell and gear upgrades' && !motes.use.includes('Spell and gear') : motes.use.includes('Spell and gear upgrades'))
    check('a mote says what it is for in its own words: on hover beside its tags, else in the cell', said, JSON.stringify(motes))
    for (const item of ['Void-Touched Potential', 'Void Fragment of the Beyond']) {
      await page.fill(SEARCH, item)
      const vm = await settle(() => readRow(page as Page, item), (r) => r?.text.includes('Raid tasks this week: 2 of 3') === true, { timeoutMs: 45_000 })
      await page.fill(SEARCH, '')
      check(`${item}: the old raid's mote and the Kunark task both count this week`, vm?.text.includes('Raid tasks this week: 2 of 3') === true, JSON.stringify(vm))
    }
    await totalAcquired(page)
    await tokenCard(page)
    await dropTheWindow(page)
    await inboxTheWindow(page, launched.app)
    await pasteWithNoPicture(page, launched.app)
    await searchAndOpen(page)
    await lootDoors(page)
    if (failures.length) await dumpArtifacts(page, 'inventory-currencies-FAIL')
  } finally {
    await launched.close()
    APP = null
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
