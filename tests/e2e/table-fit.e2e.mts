/**
 * THE TABLES FIT THEIR CONTENT (owner, 2026-12-12: "just allow things to increase to maximums if they need to
 * (set some max)"). A visual review at a 1000 px window found tables squeezing columns until the text was cut:
 * the Gear table ("ADD" as "ADI", "Level" as "Leve"), the Loot ledger ("Times looteo", "Zo"), the AA list
 * ("next 2 pt"), Wiki Gaps AAs and Spell figures, Void motes (Next tier ten lines tall), the Pet Den's Gear
 * tables (headers on three lines, names a word a line), the Maps zone pane's named mobs and the Raid Targets
 * list. They all size their columns through `lib/columnFit.ts` now; this spec opens each at 1280 and 1000 px
 * and asks the drawn page (`clipGuards.mts`) that no text is cut without a title and no column is squeezed to
 * a word a line, and that the page itself never scrolls sideways (a wide table scrolls in its own box).
 *
 * Run: `npm run test:e2e -- table-fit`. Set `EQ_E2E_SHOTS=<folder>` for pictures (`<width>-<screen>.png`).
 */
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, sleep } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'
import { shootWindow } from './windowShot.mjs'
import { expectNoCutText } from './clipGuards.mjs'

const id = (s: string): string => `[data-testid="${s}"]`

const appears = (p: Page, sel: string, ms = 20_000): Promise<boolean> =>
  p.waitForSelector(sel, { timeout: ms }).then(
    () => true,
    () => false
  )

/** The window's content to `width` x 860, the size the review was taken at. */
async function resize(app: ElectronApplication, page: Page, width: number): Promise<void> {
  const win = await app.browserWindow(page)
  await win.evaluate((w, wd) => {
    w.setContentSize(wd, 860)
  }, width)
  await sleep(600)
}

/** The page never scrolls sideways: a table wider than its pane scrolls in its own box. */
async function expectNoPageScroll(page: Page, label: string): Promise<void> {
  const over = await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement
    return el.scrollWidth - el.clientWidth
  })
  check(`[${label}] the page does not scroll sideways`, over <= 1, `${String(over)}px over`)
}

/** The window being judged: the app, its page and the width it is drawn at. */
interface At {
  app: ElectronApplication
  page: Page
  w: number
}

/** One screen: shoot it, then judge every root that is drawn. A root not drawn is said, not failed, when `optional`. */
async function judge({ app, page, w }: At, name: string, roots: readonly string[], optional = false): Promise<void> {
  await sleep(500)
  await shootWindow(app, page, `${String(w)}-${name}`)
  for (const root of roots) {
    const drawn = await appears(page, root, optional ? 4_000 : 20_000)
    if (!drawn) {
      if (optional) console.log(`  (${name}: ${root} not drawn with this fixture)`)
      else check(`[${String(w)} ${name}] ${root} is drawn`, false)
      continue
    }
    await expectNoCutText(page, root, `${String(w)} ${name} ${root}`)
  }
  await expectNoPageScroll(page, `${String(w)} ${name}`)
}

async function gear(at: At): Promise<void> {
  const { page, w } = at
  await page.click(id('nav-gear'), { timeout: 30_000 })
  await page.click(id('tab-gear'), { timeout: 15_000 }).catch(() => undefined)
  await appears(page, id('gear-row'), 30_000)
  check(`[${String(w)} gear] the table is in its fitted layout`, (await page.getAttribute(id('gear-table'), 'data-layout')) === 'fit')
  await expectMeasureAgrees(page, w)
  await expectGearFits(page, w)
  await judge(at, 'gear', [id('gear-table')])
  await page.click(id('tab-voidMotes'), { timeout: 15_000 })
  await appears(page, id('gear-motes-row'), 20_000)
  await judge(at, 'gear-void-motes', [id('gear-motes-list')])
}

/**
 * THE MEASURE AGREES WITH THE DRAWING. The fit measures text off the page (a canvas in the theme's font, at the
 * cell's size and weight; `lib/textWidth.ts`); each drawn Gear body cell's plain text is measured both ways, and
 * the two must agree within 2 px, or every fitted width is off by the difference. And no column the fit sized
 * is narrower than its widest drawn cell's text plus the cell's own padding, unless that cell says itself on
 * hover (a long tail past the column's `cover`).
 */
async function expectMeasureAgrees(page: Page, w: number): Promise<void> {
  // a string body: no named helpers can reach the page (the test loader's __name)
  const r = (await page.evaluate(`(() => {
    const ctx = document.createElement('canvas').getContext('2d')
    let worst = 0, judged = 0
    const short = []
    for (const td of Array.from(document.querySelectorAll('[data-testid="gear-row"] td'))) {
      if (td.children.length > 0) continue
      const text = (td.textContent || '').trim()
      if (text === '') continue
      const s = getComputedStyle(td)
      ctx.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
      const range = document.createRange()
      range.selectNodeContents(td)
      const drawn = range.getBoundingClientRect().width
      worst = Math.max(worst, Math.abs(drawn - ctx.measureText(text).width))
      judged++
      const need = drawn + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight)
      if (need > td.getBoundingClientRect().width + 1 && !td.hasAttribute('title')) short.push(text)
    }
    return { worst: Math.round(worst * 10) / 10, judged, short: short.slice(0, 5) }
  })()`)) as { worst: number; judged: number; short: string[] }
  check(`[${String(w)} gear] the canvas measure agrees with the drawn text within 2 px`, r.judged > 0 && r.worst <= 2, `${String(r.judged)} cells, worst ${String(r.worst)} px`)
  check(`[${String(w)} gear] no drawn cell is wider than its column without a title`, r.short.length === 0, r.short.join(' | '))
}

/**
 * THE DEFAULT GEAR SET FITS A 1280 PX WINDOW (owner, 2026-12-14: the stat columns sat behind a sideways scroll;
 * "size the Gear table's columns to their typical text and tighten the padding", Own and Level kept): no sideways
 * scroll in the list's box at 1280 and wider, the Item column taking the room left; at 1000 the table may scroll in
 * its own box (the page never does, `judge`). The detail names every header's drawn width.
 */
async function expectGearFits(page: Page, w: number): Promise<void> {
  const r = (await page.evaluate(`(() => {
    const list = document.querySelector('[data-testid="gear-list"]')
    const table = document.querySelector('[data-testid="gear-table"]')
    const heads = Array.from(document.querySelectorAll('[data-testid="gear-table"] thead th')).map((th) => (th.textContent || '').trim() + ' ' + Math.round(th.getBoundingClientRect().width))
    return { over: list ? list.scrollWidth - list.clientWidth : -1, pane: list ? list.clientWidth : 0, table: table ? Math.round(table.getBoundingClientRect().width) : 0, heads }
  })()`)) as { over: number; pane: number; table: number; heads: string[] }
  const detail = `${String(r.over)}px over a ${String(r.pane)}px pane, table ${String(r.table)}: ${r.heads.join(', ')}`
  console.log(`  [${String(w)} gear] ${detail}`)
  if (w < 1280) return
  check(`[${String(w)} gear] the default set needs no sideways scroll`, r.over <= 1, detail)
  check(`[${String(w)} gear] Own and Level are drawn`, r.heads.some((h) => h.startsWith('Own')) && r.heads.some((h) => h.startsWith('Level')), detail)
  check(`[${String(w)} gear] the table fills its pane`, Math.abs(r.table - r.pane) <= 2, detail)
}

async function loot(at: At): Promise<void> {
  const { page } = at
  await page.click(id('nav-loot'), { timeout: 30_000 })
  await appears(page, id('loot-row'), 30_000)
  await judge(at, 'loot', ['[data-testid="loot-grouped-table"], [data-testid="loot-flat-table"], [data-testid="loot-engine-table"]'])
}

async function aa(at: At): Promise<void> {
  const { page } = at
  await page.click(id('nav-aa'), { timeout: 30_000 })
  await page.click(id('aa-tab-general'), { timeout: 15_000 })
  await appears(page, id('aa-row'), 20_000)
  await judge(at, 'aa-general', [id('aa-list-scroll')])
}

async function gaps(at: At): Promise<void> {
  const { page } = at
  await page.click(id('nav-gaps'), { timeout: 30_000 })
  for (const domain of ['aa', 'figure']) {
    await page.click(`${id('gaps-domain')} button[value="${domain}"]`, { timeout: 15_000 })
    await sleep(800)
    const rows = await countOf(page, id('gaps-row'))
    await judge(at, `gaps-${domain}`, rows > 0 ? [id('gaps-table')] : [], true)
  }
}

async function pets(at: At): Promise<void> {
  const { page, w } = at
  await page.click(id('nav-pets'), { timeout: 30_000 })
  await appears(page, id('pets-view'), 20_000)
  await judge(at, 'pets-gear', [id('pets-plan'), id('pets-storage-table'), id('pets-wish-table')], true)
  // Side by side only when the Best gear card's table fits beside Your pets; below it otherwise.
  const boxes = await page.evaluate(() => {
    // no named helpers in a page body (WORKFLOW.md, "Screenshots of the hidden app")
    const your = document.querySelector('[data-testid="pets-your"]')?.getBoundingClientRect()
    const best = document.querySelector('[data-testid="pets-best"]')?.getBoundingClientRect()
    const table = document.querySelector('[data-testid="pets-plan"]')
    const box = table?.parentElement
    return { yourBottom: your?.bottom ?? 0, bestTop: best?.top ?? 0, scroll: box === null || box === undefined ? 0 : box.scrollWidth - box.clientWidth }
  })
  // Side by side only when its table fits there: a table wider than its card means the card has stacked.
  const stacked = boxes.bestTop >= boxes.yourBottom
  check(`[${String(w)} pets-gear] Best gear sits beside Your pets only when its table fits there`, stacked || boxes.scroll <= 1, JSON.stringify(boxes))
  await page.$eval(id('pets-storage'), (el) => el.scrollIntoView({ block: 'start' })).catch(() => undefined)
  await judge(at, 'pets-gear-storage', [], true)
}

async function maps(at: At): Promise<void> {
  const { page } = at
  await page.click(id('nav-maps'), { timeout: 30_000 })
  await page.click(id('maps-tab-map'), { timeout: 15_000 }).catch(() => undefined)
  await page.click(id('maps-zone-filter'), { timeout: 15_000 })
  await page.fill(id('maps-zone-filter'), 'Innothule')
  await page.click(id('maps-zone-row'), { timeout: 15_000 })
  await appears(page, id('maps-pane-mob'), 20_000)
  await judge(at, 'maps-zone', [id('maps-pane')])
}

async function bosses(at: At): Promise<void> {
  const { page } = at
  await page.click(id('nav-bosses'), { timeout: 30_000 })
  await page.click(id('boss-layout-list'), { timeout: 15_000 })
  for (const d of ['compact', 'medium']) {
    await page.click(id(`boss-density-${d}`), { timeout: 15_000 })
    await appears(page, id('boss-row'), 20_000)
    await judge(at, `bosses-list-${d}`, [id('boss-roster')])
  }
}

/** Every screen at one width; a screen that throws is a failed check, and the next one still runs. */
async function everyScreen(at: At): Promise<void> {
  for (const screen of [gear, loot, aa, gaps, pets, maps, bosses]) {
    try {
      await screen(at)
    } catch (err) {
      check(`[${String(at.w)} ${screen.name}] the screen opens`, false, String(err).slice(0, 200))
    }
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close } = await launchOnFixture('e2e-planner.log', { maps: true, inventory: 'Primitive_freeport-Inventory.txt' })
  try {
    const page = await mainWindow(app)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    check('the app lands on the nav', await appears(page, id('nav-gear'), 60_000))
    for (const w of [1280, 1000]) {
      await resize(app, page, w)
      await everyScreen({ app, page, w })
    }
    // Wider than the review's two: the Gear table's Item column takes the room left, nothing else moves.
    await resize(app, page, 1600)
    await gear({ app, page, w: 1600 })
    check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
    await dumpArtifacts(page, failures.length ? 'table-fit-FAIL' : 'table-fit-pass')
  } finally {
    await close()
  }
  reportRun()
}

void main()
