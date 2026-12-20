/**
 * Headless Electron spec for THE AUCTION HOUSE TAB (owner, 2026-12-16; it was the Bazaar tab, whose view id and test
 * ids it keeps; requirements/bazaar-tab.md).
 *
 * The numbers are pinned without a window (tests/auctionLedger.test.mts, tests/auctionItems.test.mts) and the line
 * shapes by the engine (engine/crates/fold/tests/auction_house_lines.rs). This proves the WIRING:
 *   - a log's own sales, purchases and take-downs reach the ledger through the engine beside its trade chat offers,
 *     the tiles add up his money alone, and a sale made while away says so;
 *   - a sale printed while the app runs arrives by itself;
 *   - one quiet row: the filters are closed as the tab opens, a filter that is on is a chip that takes it off;
 *   - Both / Auction House / Trade chat and Days narrow it; By item lists both sides' prices; a name opens its panel;
 *   - the graphs draw and fold away;
 *   - at 900 px every short cell of the ledger is shown whole (2026-12-16: "Taken do..."), and a name pressed
 *     with the page scrolled down brings its panel into view;
 *   - a watch, Ledger / By item and the folded graphs are still there after a reload;
 *   - the alert ships off and raises nothing; on, two equal sales in one second raise it twice and are two sales.
 *
 * Run: `npm run test:e2e -- auction-house`. `EQ_E2E_SHOTS=<folder>` takes pictures at 1280 and 900 px;
 * `EQ_E2E_AH_LOG=<file>` reads another log's lines instead (pictures, and the ledger's cells at three widths; no counts checked).
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle, sleep } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { tapOutput } from './engineSteps.mjs'
import { expectShownWhole } from './layoutGuards.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'

const at = (id: string): string => `[data-testid="${id}"]`
const VIEW = at('bazaar-view')
const ROW = at('bazaar-ledger-row')
const HOUR = 3_600_000

let APP: ElectronApplication | null = null

/** Three days of trades: two sales while playing, one while away, a purchase, a take-down, and two chat offers. */
function trades(log: FixtureLog): void {
  const now = Date.now()
  const line = (hoursAgo: number, ...said: string[]): void => {
    log.appendAt(new Date(now - hoursAgo * HOUR), ...said)
  }
  line(
    60,
    'You have received a new parcel delivery containing 4 Bone Chips from Auction House!',
    'You send80 platinum to Soandso.',
    'You successfully purchased 4 Bone Chips(s) from Soandso. The item has been sent to your parcels.'
  )
  line(59, "Klok Koglin told you, 'I'll give you 3 copper per Bone Chips'")
  line(58, "Leric tells General:1, 'WTS Fleeting Quiver 20k pst'")
  line(57, "Aaron tells General:1, 'WTB Fleeting Quiver 15k'")
  line(56, 'Your Auction House listing of Spell: Malo x1 sold for 100 platinum. After commission, 95 platinum has been sent to your parcels.')
  line(30, 'Klok Koglin hands you the Money (95p) that was sent from Auction House.', 'Klok Koglin hands you the Money (950p) that was sent from Auction House.')
  line(29, 'Your listing has been taken down. The item is on its way to your parcels.', 'You have received a new parcel delivery containing 1 Fleeting Quiver from Auction House!')
  line(28, 'Your item is now listed at the Auction House.')
}

/** A picture of the hidden window at a width (docs/community/agent/WORKFLOW.md, "Screenshots of the hidden app"). */
async function shoot(p: Page, name: string, widths: readonly number[] = [1280, 900]): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '' || APP === null) return
  mkdirSync(dir, { recursive: true })
  for (const width of widths) {
    try {
      const win = await APP.browserWindow(p)
      const b64 = await win.evaluate(async (w, size) => {
        w.setContentSize(size, 860)
        const rect = { x: 0, y: 0, width: size, height: 860 }
        for (const ms of [500, 300]) {
          w.webContents.invalidate()
          await w.webContents.capturePage(rect, { stayHidden: true })
          await new Promise((r) => setTimeout(r, ms))
        }
        w.webContents.invalidate()
        return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
      }, width)
      writeFileSync(join(dir, `${name}-${String(width)}.png`), Buffer.from(b64, 'base64'))
    } catch (err) {
      console.log(`shot ${name}: ${String(err)}`)
    }
  }
}

const text = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => (el as HTMLElement).innerText).catch(() => '')
const appears = (p: Page, sel: string, ms = 30_000): Promise<boolean> =>
  p.waitForSelector(sel, { timeout: ms }).then(
    () => true,
    () => false
  )
const reads = async (p: Page, name: string, sel: string, want: string): Promise<boolean> => {
  const got = await settle(() => text(p, sel), (t) => t === want, { timeoutMs: 15_000 })
  return check(name, got === want, got)
}
/** A select of the Filters panel: opened, and one of its choices pressed. */
async function choose(p: Page, id: string, label: string): Promise<void> {
  await p.locator(`.MuiTextField-root:has(${at(id)}) [role="combobox"]`).click()
  await p.getByRole('option', { name: label, exact: true }).click()
}

async function openTab(p: Page): Promise<boolean> {
  if (!check('the app lands on the nav', await appears(p, at('nav-bazaar'), 60_000))) return false
  check('the side menu says Auction House', (await text(p, at('nav-bazaar'))).includes('Auction House'))
  await p.click(at('nav-bazaar'), { timeout: 30_000 })
  return check('the tab opens', await appears(p, VIEW))
}

async function stepLedger(p: Page): Promise<void> {
  await reads(p, 'every trade and offer is a row', at('bazaar-ledger-count'), '6 rows')
  await reads(p, 'In is what reached him, the sale made while away included', at('bazaar-in'), '+1,045p')
  await reads(p, 'Out is what he paid', at('bazaar-out'), '-80p')
  await reads(p, 'Net is one less the other, whatever chat asked', at('bazaar-net'), '+965p')
  await reads(p, 'the chat offers are counted apart', at('bazaar-offers-count'), '2')
  const rows = await text(p, at('bazaar-ledger-scroll'))
  check('money with no item says why', rows.includes('Sold while you were away'))
  check('the take-down is named by its parcel', (await text(p, `${ROW}[data-dir="down"]`)).includes('Fleeting Quiver'))
  check('a chat line shows what was said', rows.includes('WTS Fleeting Quiver 20k pst'))
  check('the running total ends on the net', (await text(p, ROW)).length > 0 && rows.includes('965p'))
  check('the filters are closed, with nothing under the row', (await countOf(p, at('bazaar-filter-panel'))) + (await countOf(p, at('bazaar-active-filters'))) === 0)
  await shoot(p, '1-ledger')
}

async function stepLive(p: Page, log: FixtureLog): Promise<void> {
  log.append('Your Auction House listing of Cobalt Gauntlets +1 x2 sold for 200 platinum. After commission, 190 platinum has been sent to your parcels.')
  await reads(p, 'a sale while the app runs arrives by itself', at('bazaar-in'), '+1,235p')
  check('…as the newest row, with its tier', /Cobalt Gauntlets\s*\+1/.test(await text(p, ROW)))
}

async function stepFilters(p: Page): Promise<void> {
  await p.click(at('bazaar-source-ah'))
  await reads(p, 'Auction House shows his own trades only', at('bazaar-ledger-count'), '5 rows')
  check('…and no tile for the offers', (await countOf(p, at('bazaar-tile-offers'))) === 0)
  await p.click(at('bazaar-source-chat'))
  await reads(p, 'Trade chat shows the offers only', at('bazaar-ledger-count'), '2 rows')
  check('…with no money on screen', (await countOf(p, at('bazaar-tile-in'))) === 0)
  await p.click(at('bazaar-source-both'))
  await p.click(at('bazaar-filters'))
  await choose(p, 'bazaar-dir', 'Sale')
  await reads(p, 'Direction: Sale lists the three sales', at('bazaar-ledger-count'), '3 rows')
  await choose(p, 'bazaar-kind', 'Spell scrolls')
  await reads(p, 'Item type: Spell scrolls leaves one', at('bazaar-ledger-count'), '1 row')
  check('…and says the nameless sale is left out', (await text(p, at('bazaar-left-out'))).includes('1 sale made while you were away, 950p, is left out'))
  check('the button counts them', (await text(p, at('bazaar-filter-count'))).includes('2'))
  await shoot(p, '2-filters')
  await p.click(at('bazaar-filters'))
  await p.click(at('bazaar-active-kind'))
  await reads(p, 'a chip takes its filter off, with the panel closed', at('bazaar-ledger-count'), '3 rows')
  await p.click(at('bazaar-clear-filters'))
  await reads(p, 'Clear all takes off the rest', at('bazaar-ledger-count'), '7 rows')
  await p.click(at('bazaar-days-1'))
  const today = await settle(() => text(p, at('bazaar-in')), (t) => t !== '+1,235p', { timeoutMs: 10_000 })
  check('Today drops the older sales', today === '+190p', today)
  await p.click(at('bazaar-days-0'))
}

async function stepItems(p: Page): Promise<void> {
  await p.click(at('bazaar-view-items'))
  check('By item lists a row per item', await appears(p, at('bazaar-row-Fleeting Quiver|0'), 10_000))
  check('Popular and All tiers as one are there, and only there', (await countOf(p, at('bazaar-popular'))) + (await countOf(p, at('bazaar-combine-tiers'))) === 2)
  const quiver = await text(p, at('bazaar-row-Fleeting Quiver|0'))
  check('…with chat prices', quiver.includes('20k') && quiver.includes('15k'), quiver)
  check('…and his own beside them', (await text(p, at('bazaar-row-Bone Chips|0'))).includes('20p'))
  await p.click(at('bazaar-row-Fleeting Quiver|0'))
  const panel = await settle(() => text(p, at('bazaar-detail')), (t) => t.includes('Fleeting Quiver'), { timeoutMs: 10_000 })
  check('a row opens its prices', panel.includes('Asking (selling)') && panel.includes('A merchant pays'), panel.slice(0, 200))
  check('the two price charts draw', (await appears(p, `${at('bazaar-chart')} svg`, 5_000)) && (await appears(p, `${at('bazaar-hours-chart')} svg`, 5_000)))
  check('who is offering, and his take-down in the same list', panel.includes('Leric') && panel.includes('Taken down'))
  await shoot(p, '3-by-item')
  await p.click(at('bazaar-watch-on'))
  check('a watch chips the row', await appears(p, `${at('bazaar-row-Fleeting Quiver|0')} ${at('bazaar-watch-chip')}`, 10_000))
  await p.click(at('bazaar-combine-tiers'))
  check('All tiers as one shows the Price at slider and the tiers', (await appears(p, at('bazaar-price-tier'), 5_000)) && (await appears(p, at('bazaar-tiers'), 5_000)))
  await p.click(at('bazaar-combine-tiers'))
  await p.click(at('bazaar-hide-detail'))
  check('Hide details folds the panel to a bar', await appears(p, at('bazaar-detail-hidden'), 5_000))
}

async function stepLedgerPick(p: Page): Promise<void> {
  await p.click(at('bazaar-view-ledger'))
  await p.locator(ROW, { hasText: 'Bone Chips' }).locator(at('planner-donor-name')).click()
  const panel = await settle(() => text(p, at('bazaar-detail')), (t) => t.includes('Bone Chips'), { timeoutMs: 10_000 })
  check('a name in the ledger opens the same panel over it', panel.includes('You last paid 20p; a merchant pays 3c.'), panel.slice(0, 200))
  await p.click(at('bazaar-close-detail'))
  check('Close shuts it', (await settle(() => countOf(p, at('bazaar-detail')), (n) => n === 0, { timeoutMs: 5_000 })) === 0)
}

/** The window's content to `width` x 860. */
async function resize(p: Page, width: number): Promise<void> {
  const win = await APP?.browserWindow(p)
  await win?.evaluate((w, wd) => {
    w.setContentSize(wd, 860)
  }, width)
  await settle(() => p.evaluate(() => window.innerWidth), (w) => Math.abs(w - width) < 24, { timeoutMs: 5_000 })
}

/** The folded ledger: no short cell cut, the away sale's words included, and a pressed name's panel on screen. */
async function stepNarrow(p: Page): Promise<void> {
  await resize(p, 900)
  const folded = await settle(() => text(p, at('bazaar-ledger-sort-dir')), (t) => t.includes('Type and direction'), { timeoutMs: 5_000 })
  check('at 900 px the ledger folds its columns', folded.includes('Type and direction'), folded)
  await expectShownWhole(p, at('bazaar-ledger-cell'), 'the ledger at 900 px')
  const away = await p.locator(ROW, { hasText: 'Sold while you were away' }).locator('td').nth(1).evaluate((el) => el.scrollWidth - el.clientWidth)
  check('an away sale says its words whole', away <= 1, `${String(away)}px cut`)
  await p.$eval(at('app-content'), (el) => el.scrollTo(0, 420))
  await p.locator(ROW, { hasText: 'Bone Chips' }).locator(at('planner-donor-name')).click()
  const top = (): Promise<number> => p.$eval(at('bazaar-detail'), (el) => el.getBoundingClientRect().top).catch(() => -9999)
  const stood = await settle(top, (y) => y >= 0 && y < 400, { timeoutMs: 5_000 })
  check('a name pressed with the page scrolled down brings its panel into view', stood >= 0 && stood < 400, `${String(Math.round(stood))}px from the top`)
  await p.click(at('bazaar-close-detail'))
  await resize(p, 1280)
}

async function stepGraphs(p: Page): Promise<void> {
  for (const g of ['money', 'sellers', 'bargains', 'busy']) check(`the ${g} graph draws`, await appears(p, `${at(`bazaar-graph-${g}`)} svg`, 5_000))
  check('what sells names the items, and says the nameless sale is not there', (await p.$eval(at('bazaar-graph-sellers'), (el) => el.textContent ?? '')).includes('Cobalt Gauntlets +1'))
  check('…in words', (await text(p, at('bazaar-graph-sellers'))).includes('1 sale made while you were away is not here'))
  const topOf = (id: string): Promise<number> => p.$eval(at(id), (el) => el.getBoundingClientRect().top)
  check('the graphs stand over the list', (await topOf('bazaar-graphs')) < (await topOf('bazaar-view-ledger')))
  await p.$eval(at('app-content'), (el) => el.scrollTo(0, 0))
  await shoot(p, '4-graphs')
  await p.click(at('bazaar-graphs-toggle'))
  check('Hide graphs folds them away', (await settle(() => countOf(p, at('bazaar-graph-money')), (n) => n === 0, { timeoutMs: 5_000 })) === 0)
}

async function stepAlert(p: Page, log: FixtureLog): Promise<void> {
  await p.click(at('nav-alerts'))
  const row = p.locator(at('alert-row'), { hasText: 'Something sold at the Auction House' })
  const there = await settle(() => row.count(), (n) => n === 1, { timeoutMs: 15_000 })
  if (!check('the Something sold alert is on the Alerts tab', there === 1) || APP === null) return
  const out = tapOutput(APP)
  const fires = (): number => out.text().split('\n').filter((l) => l.includes('data-server fire: Something sold at the Auction House')).length
  const onOff = row.locator('input[type="checkbox"]').first()
  check('…and off', !(await onOff.isChecked()))
  check('…so the sales so far raised nothing', fires() === 0, String(fires()))
  await onOff.click()
  await settle(() => onOff.isChecked(), (on) => on, { timeoutMs: 5_000 })
  await sleep(1_000) // the engine is told of the change behind the switch
  const sale = 'Your Auction House listing of Cobalt Gauntlets +1 x2 sold for 200 platinum. After commission, 190 platinum has been sent to your parcels.'
  log.append(sale, sale)
  const n = await settle(() => Promise.resolve(fires()), (x) => x >= 2, { timeoutMs: 15_000 })
  check('on, it fires once for each of two equal sales in one second', n === 2, String(n))
  await p.click(at('nav-bazaar'))
  await reads(p, 'and both are money in the ledger', at('bazaar-in'), '+1,615p')
}

async function stepKept(p: Page): Promise<void> {
  await p.click(at('bazaar-view-items'))
  await p.reload()
  if (!(await openTab(p))) return
  check('By item is remembered', await appears(p, at('bazaar-scroll'), 15_000))
  check('the watch is still on the row', await appears(p, `${at('bazaar-row-Fleeting Quiver|0')} ${at('bazaar-watch-chip')}`, 15_000))
  check('the graphs are still folded', (await countOf(p, at('bazaar-graphs'))) === 1 && (await countOf(p, at('bazaar-graph-money'))) === 0)
  await p.click(at('bazaar-view-ledger'))
}

/** Pictures of another log: each state at both widths. */
async function tour(p: Page): Promise<void> {
  await settle(() => text(p, at('bazaar-ledger-count')), (t) => t !== '' && t !== '0 rows', { timeoutMs: 60_000 })
  console.log(`tour: ${(await text(p, at('bazaar-tiles'))).split('\n').join(' | ')} | ${await text(p, at('bazaar-ledger-count'))}`)
  await shoot(p, 'real-1-ledger')
  for (const width of [1280, 1000, 900]) {
    await resize(p, width)
    for (const src of ['ah', 'chat', 'both']) {
      await p.click(at(`bazaar-source-${src}`))
      for (let y = 0; y < 12_000; y += 600) {
        await p.$eval(at('bazaar-ledger-scroll'), (el, to) => el.scrollTo(0, to), y)
        await sleep(80)
        await expectShownWhole(p, at('bazaar-ledger-cell'), `${src} at ${String(width)} px, ${String(y)} down`)
      }
    }
  }
  await resize(p, 1280)
  await p.$eval(at('bazaar-ledger-scroll'), (el) => el.scrollTo(0, 0))
  await p.click(at('bazaar-filters'))
  await choose(p, 'bazaar-dir', 'Sale')
  await choose(p, 'bazaar-class', 'Shaman')
  await choose(p, 'bazaar-min-price', '100P and up')
  await shoot(p, 'real-2-filters')
  await p.click(at('bazaar-clear-filters'))
  await p.click(at('bazaar-filters'))
  await p.click(at('bazaar-view-items'))
  await shoot(p, 'real-3-items')
  await p.click(at('bazaar-hide-detail'))
  await shoot(p, 'real-4-items-folded')
  await p.$eval(at('app-content'), (el) => el.scrollTo(0, 0))
  await shoot(p, 'real-5-graphs')
  await p.$eval(at('app-content'), (el) => el.scrollTo(0, el.scrollHeight))
  await shoot(p, 'real-6-graphs-end')
}

async function walk(p: Page, log: FixtureLog): Promise<void> {
  await stepLedger(p)
  await stepLive(p, log)
  await stepFilters(p)
  await stepItems(p)
  await stepLedgerPick(p)
  await stepNarrow(p)
  await stepGraphs(p)
  await stepAlert(p, log)
  await stepKept(p)
  const over = await p.$eval(at('app-content'), (el) => el.scrollWidth - el.clientWidth)
  check('the page never scrolls sideways', over <= 0, String(over))
}

async function main(): Promise<void> {
  buildIfStale()
  const other = process.env.EQ_E2E_AH_LOG
  const log = stageFixture('e2e-copy.log')
  if (other === undefined) trades(log)
  else appendFileSync(log.logPath, readFileSync(other))
  try {
    const launched = await launchOnFixture(log)
    APP = launched.app
    try {
      const page = await mainWindow(launched.app)
      const errors: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      page.on('pageerror', (e) => errors.push(String(e)))
      if (await openTab(page)) await (other === undefined ? walk(page, log) : tour(page))
      check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
      await dumpArtifacts(page, failures.length ? 'auction-house-FAIL' : 'auction-house-pass')
    } finally {
      await launched.close()
      APP = null
    }
  } finally {
    await log.dispose()
  }
  reportRun()
}

void main()
