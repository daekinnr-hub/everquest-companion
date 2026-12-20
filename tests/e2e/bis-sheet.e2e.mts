/**
 * The gear area's Best in slot tab (Malkil and the owner, 2026-11-24; plans/2026-11-24-bis-sheet.md),
 * driven in a hidden window. The scoring, the defaults and the sheet are unit-tested
 * (tests/tierWeights.test.mts, tests/bisSheet.test.mts, tests/bisView.test.mts); what only a window
 * can prove is the chain:
 *
 *   1. the tab sits between Gear and Recommended and mounts the board and the sheet;
 *   2. the board draws the seven lanes and a chip per stat; clicking a chip opens its menu, and
 *      picking Unassigned moves the chip to the Unassigned (Off) lane and marks the board edited;
 *   3. the sheet fills (a card per cell, most with an item) and reads the staged
 *      `/outputfile inventory` dump's worn items;
 *   4. the choice survives a relaunch on the same profile (`eq.gear.tiers`), and Reset brings the
 *      default back;
 *   5. Exclude item takes the pick off its card, another takes its place, the Excluded chip lists it
 *      (after a relaunch too), and Put back returns it (Malkil, 2026-12-12);
 *   6. My buffs is on, the totals say what race, AAs and buffs give an attribute, and unticking it
 *      lowers that (owner, 2026-12-12);
 *   7. an item just looted says where in its hover, with the Diff column beside it (owner, 2026-12-12);
 *   8. the Gear tab's BEST header says it is scored by the tier list;
 *   9. Hit my targets (owner, 2026-12-12): the switch, the sets of targets, the line that says what is
 *      reached and short, "most possible" beside a target nothing reaches, a typed target; the switch
 *      and the targets survive a relaunch, and Best by tier brings the same picks back.
 *  10. the Upgrade control's Amplified box at +11 (owner's windows, 2026-12-12): off at first,
 *      ticked the label and a slot's hover (behind its Details) say amplified, and it is still ticked after a relaunch;
 *  14. a runner-up's skill mod line says what it counts as, and its hover has the mod as an estimate row with the
 *      same amount in its Diff (owner, 2026-12-14; bisHoverSteps.mts); the card's hover stays shut under its open
 *      swap menu (bisSwapSteps.mts);
 *  11. no word on the sheet breaks across lines, with the RANGE card's Next best list open, at the window's width
 *      and at the narrowest card (owner, 2026-12-12).
 *  13. the picks rearrange (owner, 2026-12-13: the Any slots' picks swap with each other and with their own slots): a
 *      card's swap button lists only the cells it can trade with and swaps the two items; a card dragged onto another
 *      outlines only the cards it may go to and swaps on the drop; the board total stays (or the line says why not);
 *      the arrangement survives Hit my targets and back and a relaunch, and Reset arrangement puts the sheet's own back.
 *  12. the cards stand in aligned rows (owner, 2026-12-13): at 1000, 1280, 1600 and 2228 px, closed, every row's card
 *      tops are level and its cards equally tall; with HEAD open only the cards under it in its column move, by the
 *      same px, and no other card grows; closing it gives the grid back. At whichever of 1280, 1600 and 2228 px has the
 *      narrowest card (1600 px, 428 px cards, on 2026-12-15) every card opened in turn shows its item and Next best names
 *      on one line beside their buttons (2026-12-13; a wider card cannot fail where the narrowest passes). The
 *      page never scrolls sideways at 1000, 1280, 1600, 1746, 1920, 2110 and 2228 px (the owner's windows: six cards a row,
 *      the toolbar's first row ending at its edge), nor after the window shrinks from 2560 px with HEAD open; nothing
 *      in or around the page can be scrolled sideways even with no scrollbar (a drag-select scrolls overflow: hidden); with
 *      Hit my targets picked, at 1000 and 1280 px (its bug was at 1000-1100 px). Steps in bisPackedSteps.mts.
 *  15. the lock (owner, 2026-12-14): a Next best row's lock makes it the pick; "Lock worn" only where the worn item is
 *      neither the pick nor a Next best row, and it makes the worn item the pick; both kept after a relaunch, and
 *      unlocking gives the sheet's own picks back (bisLockSteps.mts).
 *  16. the "$" (owner, 2026-12-14): a pick players can trade that a mob drops carries the "$" chip with its hover
 *      (bisTradeSteps.mts).
 *  17. a button's tooltip is never under the compare (owner, 2026-12-15: "sometimes the hover text appears behind the
 *      comparison"): on a pick and on a Next best row, the pointer on the lock shuts the compare and the lock's tooltip
 *      is what the window draws at its centre, on a layer above the compare's (bisTipSteps.mts).
 *  18. Mana is two chips (owner, 2026-12-16): each in its own lane, one Mana row in the totals, and a board line from
 *      before the split gives the same picks (bisManaSteps.mts).
 *
 * Runs on the committed `Primitive_freeport-Inventory.txt` dump, as gear.e2e.mts does, for a pinned
 * WAR/MNK/SHM at +11.
 *
 * Run: `npm run test:e2e -- bis-sheet`. Set `EQ_E2E_SHOTS=<folder>` for pictures.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'
import { expectNoBrokenWords } from './layoutGuards.mjs'
import { cardBoxes, expectAlignedCards, type CardBox, expectNoForcedSidewaysScroll, expectNoSidewaysScroll } from './pageGuards.mjs'
import { AIMS_WIDTHS, cardWidth, namesAtNarrowestCard, resizeContent, stepHitTargetsAt } from './bisPackedSteps.mjs'
import { stepSwap, stepSwapKept, type Swapped } from './bisSwapSteps.mjs'
import { hoverDetails, stepSkillModHover } from './bisHoverSteps.mjs'
import { stepLock, stepLockKept, type Locked } from './bisLockSteps.mjs'
import { stepTradeable } from './bisTradeSteps.mjs'
import { stepManaChips, stepManaHighest } from './bisManaSteps.mjs'
import { stepLockTipOverHover } from './bisTipSteps.mjs'

const NAV = '[data-testid="nav-gear"]'
const TAB = '[data-testid="tab-bis"]'
const VIEW = '[data-testid="bis-view"]'
const CELL = '[data-testid="bis-cell"]'
const CELL_ITEM = '[data-testid="bis-cell-item"]'
const WORN = '[data-testid="bis-cell"][data-worn]'
const CHIP_AGI = '[data-testid="bis-chip-AGI"]'
const OFF_LANE = '[data-testid="bis-lane-Off"]'
const EDITED = '[data-testid="bis-edited"]'
const RESET = '[data-testid="bis-reset"]'
const DUMP_FIXTURE = 'Primitive_freeport-Inventory.txt'

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

/** The gear area's tab ids, in bar order. */
async function tabOrder(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll('[data-testid^="tab-"]')].map((el) => el.getAttribute('data-testid') ?? ''))
}

let APP: ElectronApplication | null = null

/** A picture of the hidden window (capturePage, as collections-tab.e2e.mts takes them). */
async function shoot(p: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '' || APP === null) return
  try {
    const win = await APP.browserWindow(p)
    const b64 = await win.evaluate(async (w) => {
      const b = w.getContentBounds()
      w.webContents.invalidate()
      await new Promise((r) => setTimeout(r, 300))
      return (await w.webContents.capturePage({ x: 0, y: 0, width: b.width, height: b.height }, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (err) {
    console.log(`shot ${name}: ${String(err)}`)
  }
}

/**
 * WAR/MNK/SHM at +11, whatever the log says: the loadout the targets were asked for. The Gear tab draws its BEST
 * column too (the core four plus BIS, as the Columns picker stores them), so the relaunch's header check has a
 * header to read: BEST is not a default column.
 */
async function pinTrio(page: Page): Promise<void> {
  await page.waitForSelector(NAV, { timeout: 60_000 })
  await page.evaluate(() => {
    localStorage.setItem('eq.gear.classes', JSON.stringify({ '*': ['WAR', 'MNK', 'SHM'] }))
    localStorage.setItem('eq.gear.upgrade', JSON.stringify({ full: 11, fraction: 0 }))
    localStorage.setItem('eq.gear.columns', JSON.stringify(['AC', 'HP', 'MP', 'RATIO', 'BIS']))
  })
  await page.reload()
}

async function openTab(page: Page): Promise<boolean> {
  await page.waitForSelector(NAV, { timeout: 60_000 })
  await page.click(NAV, { timeout: 15_000 })
  if (!(await until(async () => (await countOf(page, TAB)) === 1, 30_000))) return false
  await page.click(TAB, { timeout: 15_000 })
  return until(async () => (await countOf(page, VIEW)) === 1 && (await countOf(page, CELL)) === 23, 60_000)
}

async function stepFirstRun(page: Page): Promise<void> {
  check('the Best in slot tab mounts the board and 23 cells', await openTab(page))
  const order = await tabOrder(page)
  check('…between Gear and Recommended', order.indexOf('tab-bis') === order.indexOf('tab-gear') + 1 && order.indexOf('tab-plan') === order.indexOf('tab-bis') + 1, order.join(' '))
  check('the board draws seven lanes', (await countOf(page, '[data-testid^="bis-lane-"]')) === 7)
  check('most cells have an item', (await countOf(page, CELL_ITEM)) >= 18, String(await countOf(page, CELL_ITEM)))
  check('the worn items come from the staged dump', (await countOf(page, WORN)) > 0)

  await page.click(CHIP_AGI, { timeout: 15_000 })
  check('a chip opens its menu', await until(async () => (await countOf(page, '[data-testid="bis-chip-menu"]')) === 1, 10_000))
  await page.click('[data-testid="bis-menu-Off"]', { timeout: 15_000 })
  check('Unassigned moves the chip to the Unassigned lane', await until(async () => (await countOf(page, `${OFF_LANE} ${CHIP_AGI}`)) === 1, 10_000))
  check('…and the board reads edited', (await countOf(page, EDITED)) === 1)
}

const OUTSIDE_STR = '[data-testid="bis-outside-STR"]'

async function stepBuffs(page: Page, dropBook: () => void): Promise<void> {
  const str = async (): Promise<number> => Number((await page.textContent(OUTSIDE_STR)) ?? 'NaN')
  const box = page.locator('[data-testid="bis-count-buffs"] input, input[data-testid="bis-count-buffs"]').first()
  check('My buffs is on', await box.isChecked())
  check('the totals state the STR that is not gear', await until(async () => (await countOf(page, OUTSIDE_STR)) === 1 && (await str()) >= 55, 30_000), String(await str()))
  const why = async (): Promise<string> => (await page.getAttribute(OUTSIDE_STR, 'title')) ?? ''
  // The staged spellbook's Strength is a suggested buff the character can cast: its hover names it.
  const withBuffs = await until(async () => (await why()).includes('Buffs:'), 30_000)
  check('a buff in the spellbook export counts: the STR hover names it', withBuffs, await why())
  const on = await str()
  await box.click()
  check('unticked, only race, classes and AAs are left', await until(async () => !(await why()).includes('Buffs:'), 15_000), await why())
  check('…and the number falls', (await str()) < on, `${String(on)} -> ${String(await str())}`)
  // The export goes before the box is ticked again: the tick asks main for the book once more and finds none, so the
  // steps after this one judge the sheet with no buff counted, as they always have (the Hit my targets line and its
  // layout checks read differently with Strength counted).
  dropBook()
  await box.click()
  const gone = await until(async () => (await box.isChecked()) && !(await why()).includes('Buffs:') && (await why()).includes('not seen in your spellbook'), 15_000)
  check('ticked again with the export gone, no buff counts and the hover says why', gone, await why())
}

/**
 * THE OPEN CARD'S NEXT BEST NAMES NEVER BREAK MID-WORD (owner, 2026-12-12, on "Shiss / ar / Fangs": "we need to make
 * sure this type of thing NEVER happens again!"). The RANGE card open with its Next best list, at the window's width
 * and with the grid forced to its narrowest card (220 px, `SheetGrid`'s minimum); the pick line says the damage-first
 * rule in plain words.
 */
async function stepNextBestWords(page: Page): Promise<void> {
  // Ranged ratio in S: the RANGE card ranks bows damage first, so its Next best rows carry "ratio 1.47" notes (the
  // owner's case). Its lane is put back at the end.
  const chip = '[data-testid="bis-chip-RATIO_RANGED"]'
  const lane = await page.evaluate((q) => document.querySelector(q)?.closest('[data-testid^="bis-lane-"]')?.getAttribute('data-testid')?.slice('bis-lane-'.length) ?? '', chip)
  await page.click(chip, { timeout: 15_000 })
  await page.click('[data-testid="bis-menu-S"]', { timeout: 15_000 })
  await until(async () => (await countOf(page, `[data-testid="bis-lane-S"] ${chip}`)) === 1, 10_000)
  const card = page.locator('[data-testid="bis-cell"][data-cell="RANGE"]')
  await card.scrollIntoViewIfNeeded()
  await card.click({ position: { x: 12, y: 8 } })
  const open = await until(async () => (await countOf(page, '[data-testid="bis-cell"][data-cell="RANGE"] [data-testid="bis-next-row"]')) > 0, 15_000)
  if (!check(`a click opens the RANGE card's Next best list (Ranged ratio moved from ${lane} to S)`, open)) return
  const notes = await countOf(page, '[data-testid="bis-cell"][data-cell="RANGE"] [data-testid="bis-next-notes"]')
  const line = (await page.textContent('[data-testid="bis-cell"][data-cell="RANGE"] [data-testid="bis-damage-first"]').catch(() => null)) ?? ''
  check('the damage-first line says it in plain words (no "is in S")', !line.includes('is in S'), line)
  await page.mouse.move(5, 5)
  await expectNoBrokenWords(page, VIEW, `Best in slot, RANGE open (${String(notes)} rows with notes)`)
  await shoot(page, '0-range-open')
  await page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>('[data-testid="bis-cells"]')
    if (grid !== null) grid.style.gridTemplateColumns = 'repeat(auto-fill, 220px)'
  })
  const width = await page.evaluate(() => document.querySelector('[data-testid="bis-cell"][data-cell="RANGE"]')?.getBoundingClientRect().width ?? 0)
  await expectNoBrokenWords(page, VIEW, `Best in slot at the narrowest card, ${String(Math.round(width))} px`)
  const over = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="bis-cell"][data-cell="RANGE"]')
    if (c === null) return []
    const edge = c.getBoundingClientRect().right
    return Array.from(c.querySelectorAll('[data-testid="bis-next-row"] button')).filter((b) => b.getBoundingClientRect().right > edge + 1).length
  })
  check('…and every Next best button stays inside the narrow card', over === 0, String(over))
  await card.scrollIntoViewIfNeeded()
  await shoot(page, '0-range-open-narrow')
  await page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>('[data-testid="bis-cells"]')
    if (grid !== null) grid.style.gridTemplateColumns = ''
  })
  await card.click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) === 0, 10_000)
  if (lane !== '' && lane !== 'S') {
    await page.click(chip, { timeout: 15_000 })
    await page.click(`[data-testid="bis-menu-${lane}"]`, { timeout: 15_000 })
    await until(async () => (await countOf(page, `[data-testid="bis-lane-${lane}"] ${chip}`)) === 1, 10_000)
  }
}

/** The window's content to `width` x `height`, then the layout at rest (bisPackedSteps.mts). */
async function resize(page: Page, width: number, height = 900): Promise<void> {
  if (APP !== null) await resizeContent(APP, page, width, height)
}

/** The upgrade control's +11 route line shows every word: not cut, not over its box. */
async function expectRouteWhole(page: Page, prefix: string, label: string): Promise<void> {
  const q = `[data-testid="${prefix}-upgrade-how-to-11"]`
  const m = await page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)
    if (el === null) return null
    return { over: el.scrollWidth - el.clientWidth, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) }
  }, q)
  check(`[${label}] the +11 route line is not cut`, m !== null && m.over <= 1, m === null ? 'missing' : `${String(m.over)}px over, ${String(m.lines)} line(s)`)
  await expectNoBrokenWords(page, q, `${label}, +11 route line`)
}

/** Best in slot's compact slider keeps the +11 route behind its info icon (owner, 2026-12-13: fewer words on the top). */
async function expectRouteInInfo(page: Page, label: string): Promise<void> {
  const said = (await page.getAttribute('[data-testid="bis-upgrade-info"]', 'aria-label')) ?? ''
  check(`[${label}] the info icon holds the +11 route and the like-for-like note`, said.includes('Void Fragment of the Beyond') && said.includes('like for like'), said)
  check(`[${label}] …and the route is not printed on the row`, (await countOf(page, '[data-testid="bis-upgrade-how-to-11"]')) === 0)
}

/** With HEAD open: no card changes column, only the cards under HEAD in its column move, and none but HEAD grows. */
async function expectHeadPushesItsColumn(page: Page, w: number, was: ReadonlyMap<string, CardBox>): Promise<void> {
  const opened = await expectAlignedCards(page, VIEW, `Best in slot at ${String(w)} px, HEAD open`, { open: 'HEAD' })
  const headLeft = opened.find((b) => b.key === 'HEAD')?.left
  const headTop = was.get('HEAD')?.top ?? 0
  const moved = opened.filter((b) => b.left !== was.get(b.key)?.left).map((b) => b.key)
  check(`[${String(w)} px] opening HEAD moves no card to another column`, moved.length === 0, moved.join(' '))
  const pushed = opened.filter((b) => (b.left !== headLeft || b.top <= headTop + 1) && Math.abs(b.top - (was.get(b.key)?.top ?? b.top)) > 1).map((b) => b.key)
  check(`[${String(w)} px] …only the cards under HEAD in its column move`, pushed.length === 0, pushed.join(' '))
  const deltas = opened.filter((b) => b.left === headLeft && b.top > headTop + 1).map((b) => b.top - (was.get(b.key)?.top ?? b.top))
  check(`[${String(w)} px] …all by the same px`, deltas.every((d) => Math.abs(d - deltas[0]) <= 1), deltas.map((d) => d.toFixed(1)).join(' '))
  const grown = opened.filter((b) => b.key !== 'HEAD' && b.height > (was.get(b.key)?.height ?? b.height) + 1).map((b) => b.key)
  check(`[${String(w)} px] …and no card but HEAD is taller than its row's closed height`, grown.length === 0, grown.join(' '))
}

/**
 * THE CARDS STAND IN ALIGNED ROWS (owner, 2026-12-13, on the packed grid's staggered tops: "ewwww ugly", "no longer
 * aligned") AND AN OPEN CARD PUSHES ONLY ITS OWN COLUMN (2026-12-12, an open card's row stretched tall and empty:
 * "Each recommended item should sort automatically to the next row if needed, some sort of stretch panel grid or
 * something"); THE NAMES SIT ON ONE LINE (2026-12-13, "it's like the panel doesn't realize the 2 icons are inside it
 * cause the text to not have enough size"); THE PAGE NEVER SCROLLS SIDEWAYS (owner's wide windows, 2026-12-12/13).
 */
async function stepPacked(page: Page): Promise<void> {
  if (APP === null) return
  const win = await APP.browserWindow(page)
  const [w0, h0] = await win.evaluate((w) => w.getContentSize())
  const head = page.locator('[data-testid="bis-cell"][data-cell="HEAD"]')
  // The card width at each window width the names check could run at (1000 px is one column beside the tier board).
  const cardPx = new Map<number, number>()
  let keys: string[] = []
  for (const w of [1000, 1280, 1600, 2228]) {
    await resize(page, w)
    await page.mouse.move(5, 5)
    await page.evaluate(() => document.querySelector('[data-testid="bis-cells"]')?.scrollIntoView({ block: 'start' }))
    const shut = await expectAlignedCards(page, VIEW, `Best in slot at ${String(w)} px, all closed`)
    // Columns as wide as the longest name needs (owner, 2026-12-13): one at 1000 and 1280 px beside the tier board.
    const cols = new Set(shut.map((b) => b.left)).size
    if (w >= 1600) check(`[${String(w)} px] the cards fill more than one column`, cols > 1, String(cols))
    else console.log(`  info [${String(w)} px] ${String(cols)} card column(s)`)
    await shoot(page, `bisaligned-${String(w)}-closed`)
    await head.click({ position: { x: 12, y: 8 } })
    const open = await until(async () => (await countOf(page, '[data-testid="bis-cell"][data-cell="HEAD"] [data-testid="bis-next-row"]')) > 0, 15_000)
    if (!check(`[${String(w)} px] a click opens HEAD's Next best list`, open)) continue
    await page.mouse.move(5, 5)
    const was = new Map(shut.map((b) => [b.key, b]))
    await expectHeadPushesItsColumn(page, w, was)
    await shoot(page, `bisaligned-${String(w)}-head-open`)
    await head.click({ position: { x: 12, y: 8 } })
    await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) === 0, 10_000)
    const back = await cardBoxes(page, VIEW)
    const shifted = back.filter((b) => {
      const s0 = was.get(b.key)
      return s0 === undefined || Math.abs(b.top - s0.top) > 1 || Math.abs(b.height - s0.height) > 1 || b.left !== s0.left
    }).map((b) => b.key)
    check(`[${String(w)} px] closing HEAD gives the aligned grid back`, shifted.length === 0, shifted.join(' '))
    if (w !== 1000) {
      cardPx.set(w, await cardWidth(page))
      keys = shut.map((b) => b.key)
    }
  }
  // The names check runs once, in the narrowest card (bisPackedSteps.mts says why).
  await namesAtNarrowestCard(APP, page, cardPx, keys)
  for (const w of [1000, 1280, 1600, 1746, 1920, 2110, 2228]) {
    await resize(page, w)
    await page.evaluate((q) => document.querySelector(q)?.scrollTo({ top: 0 }), VIEW)
    await expectNoSidewaysScroll(page, [VIEW], `Best in slot at ${String(w)} px`)
    await expectNoForcedSidewaysScroll(page, VIEW, `Best in slot at ${String(w)} px`)
    if (w === 1000 || w === 1746 || w === 1920) await shoot(page, `bisaligned-page-${String(w)}`)
    // …with the widest card open (RANGE's Next best rows carry notes) and in Hit my targets mode.
    const range = page.locator('[data-testid="bis-cell"][data-cell="RANGE"]')
    await range.scrollIntoViewIfNeeded()
    await range.click({ position: { x: 12, y: 8 } })
    await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) > 0, 10_000)
    await page.mouse.move(5, 5)
    await expectNoSidewaysScroll(page, [VIEW], `Best in slot at ${String(w)} px, RANGE open`)
    await expectNoForcedSidewaysScroll(page, VIEW, `Best in slot at ${String(w)} px, RANGE open`)
    await range.click({ position: { x: 12, y: 8 } })
    await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) === 0, 10_000)
    // …and in Hit my targets mode, at the narrow widths its bug was reported at (bisPackedSteps.mts).
    if (AIMS_WIDTHS.includes(w)) await stepHitTargetsAt(page, w, (name) => shoot(page, name))
  }
  // A WIDE LAYOUT DOES NOT HOLD THE PAGE WIDE: six columns with HEAD open at 2560 px, then the window narrows.
  await resize(page, 2560)
  await head.click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, '[data-testid="bis-cell"][data-cell="HEAD"] [data-testid="bis-next-row"]')) > 0, 10_000)
  await resize(page, 1280)
  await page.mouse.move(5, 5)
  await expectNoSidewaysScroll(page, [VIEW], 'Best in slot shrunk from 2560 to 1280 px, HEAD open')
  await expectNoForcedSidewaysScroll(page, VIEW, 'Best in slot shrunk from 2560 to 1280 px, HEAD open')
  await head.click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) === 0, 10_000)
  // THE +11 ROUTE WRAPS, NEVER CUT (owner, 2026-12-12, "…Void Fragment of the B…" in a narrow panel) on the Gear tab's
  // toolbar; on Best in slot it sits behind the slider's info icon (owner, 2026-12-13: fewer words on the top).
  await resize(page, 1000)
  await expectRouteInInfo(page, 'Best in slot at 1000 px')
  await page.click('[data-testid="tab-gear"]', { timeout: 15_000 })
  if (await until(async () => (await countOf(page, '[data-testid="gear-upgrade-how-to-11"]')) === 1, 30_000)) {
    await expectRouteWhole(page, 'gear', 'Gear at 1000 px')
    await shoot(page, 'bisaligned-gear-1000')
  }
  await page.click(TAB, { timeout: 15_000 })
  await until(async () => (await countOf(page, CELL)) === 23, 30_000)
  await resize(page, w0, h0)
}

/** Loot the RANGE card's pick, then read its hover: the Diff column, and where you looted it. */
async function stepLooted(page: Page, append: (...lines: string[]) => number): Promise<void> {
  const card = page.locator('[data-testid="bis-cell"][data-cell="RANGE"]')
  const item = ((await card.locator('[data-testid="bis-cell-item"]').textContent()) ?? '').trim()
  append("You have entered Karnor's Castle - Group 1 (Awakened).", `--You have looted a ${item} from Chest .--`)
  await card.scrollIntoViewIfNeeded()
  const tip = async (): Promise<string> => {
    await page.mouse.move(5, 5)
    await card.hover()
    return (await page.locator('[data-testid="bis-compare"] [data-testid="looted-by-you"]').textContent({ timeout: 3_000 }).catch(() => null)) ?? ''
  }
  const said = await settle(tip, (t) => t !== '', { timeoutMs: 30_000 })
  check('the hover says where you looted it', said.includes("You looted it: Karnor's Castle \u00b7 Chest"), `${item}: ${said}`)
  await page.mouse.move(5, 5)
}

const HEAD_ITEM = '[data-testid="bis-cell"][data-cell="HEAD"] [data-testid="bis-cell-item"]'
const EXCLUDED = '[data-testid="bis-excluded"]'
const EXCLUDED_ROW = '[data-testid="bis-excluded-row"]'
const headItem = (page: Page): Promise<string> => page.evaluate((sel) => document.querySelector(sel)?.textContent?.trim() ?? '', HEAD_ITEM)

/** The HEAD pick goes, the next one comes; the relaunch step puts it back. Answers the excluded name. */
async function stepExclude(page: Page): Promise<string> {
  const best = await headItem(page)
  check('HEAD has a pick and nothing is excluded yet', best !== '' && (await countOf(page, EXCLUDED)) === 0, best)
  await page.click('[data-testid="bis-cell"][data-cell="HEAD"] [data-testid="bis-exclude"]', { timeout: 15_000 })
  check('Exclude item puts another item on the card', await until(async () => ![best, ''].includes(await headItem(page)), 15_000), `${best} -> ${await headItem(page)}`)
  check('…and the Excluded chip counts it', await until(async () => (await countOf(page, EXCLUDED)) === 1, 10_000))
  return best
}

const SUMMARY = '[data-testid="bis-aims-summary"]'
const AC_TARGET = '[data-testid="bis-target-AC"]'
const summaryText = async (page: Page): Promise<string> => ((await countOf(page, SUMMARY)) === 0 ? '' : ((await page.textContent(SUMMARY)) ?? ''))
const picks = (page: Page): Promise<string> => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => el.textContent?.trim()).join('|'), CELL_ITEM)
const aimNote = async (page: Page, stat: string): Promise<string> => (await page.textContent(`[data-testid="bis-aim-note-${stat}"]`).catch(() => null)) ?? ''

async function stepAims(page: Page): Promise<string> {
  const byTier = await picks(page)
  await shoot(page, '1-by-tier')
  await page.click('[data-testid="bis-mode-aims"]', { timeout: 15_000 })
  check('Hit my targets with none set says so, and offers the sets', await until(async () => (await summaryText(page)).startsWith('No targets yet'), 15_000), await summaryText(page))
  await shoot(page, '2-no-targets')
  await page.locator('[data-testid="bis-aims-everything"]').first().click()
  const said = await settle(() => summaryText(page), (t) => /^Reaches \d+ of 8 targets\. Short: /.test(t), { timeoutMs: 20_000 })
  check('Max everything says how many of the 8 it reaches, and what is short', /^Reaches \d+ of 8 targets\. Short: /.test(said), said)
  check('\u2026and that AGI (moved there above) and CHA, both Unassigned, are not aimed for', said.includes('Unassigned on your board: AGI, CHA.'), said)
  check('\u2026with another loadout on the cards', (await picks(page)) !== byTier)
  check('STA has a target of its own', (await countOf(page, '[data-testid="bis-target-STA"]')) === 1 && (await aimNote(page, 'STA')) !== '', await aimNote(page, 'STA'))
  await settle(() => summaryText(page), (t) => t.includes('most possible'), { timeoutMs: 10_000 })
  await shoot(page, '3-everything-cards')
  await page.locator('[data-testid="bis-aims-bar"]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid="bis-totals"] tr').last().scrollIntoViewIfNeeded()
  await shoot(page, '4-everything-totals')

  await page.fill(AC_TARGET, '9000')
  await page.press(AC_TARGET, 'Enter')
  check('a target no gear reaches says the most possible', await until(async () => /short.*most possible: \d+/.test(await aimNote(page, 'AC')), 20_000), await aimNote(page, 'AC'))
  await page.fill(AC_TARGET, '700')
  await page.press(AC_TARGET, 'Enter')
  check('a lower one is reached', await until(async () => (await aimNote(page, 'AC')) === 'reached', 20_000), await aimNote(page, 'AC'))

  await page.click('[data-testid="bis-mode-tier"]', { timeout: 15_000 })
  check('Best by tier brings the same picks back, no targets on screen', await until(async () => (await picks(page)) === byTier && (await countOf(page, SUMMARY)) === 0 && (await countOf(page, AC_TARGET)) === 0, 20_000))
  await page.click('[data-testid="bis-mode-aims"]', { timeout: 15_000 })
  check('\u2026and the targets were kept', await until(async () => (await aimNote(page, 'AC')) === 'reached', 20_000), await summaryText(page))
  await page.locator('[data-testid="bis-aims-melee"]').last().click()
  await until(async () => / of 5 targets|all 5 targets/.test(await summaryText(page)), 20_000)
  await shoot(page, '5-melee-totals')
  await page.locator(VIEW).evaluate((el) => el.scrollTo(0, 0))
  const card = page.locator('[data-testid="bis-cell"][data-cell="CHEST"]')
  await card.hover()
  await page.waitForSelector('[data-testid="bis-compare"]', { timeout: 10_000 }).catch(() => null)
  await shoot(page, '6-melee-hover')
  await page.mouse.move(5, 5)
  return summaryText(page)
}

const AMPLIFIED = '[data-testid="bis-amplified"] input, input[data-testid="bis-amplified"]'
const UPGRADE_LABEL = '[data-testid="bis-upgrade-label"]'

/** The slider's Amplified box at +11: ticking it reaches the label and a slot's hover (the numbers are unit-tested). */
async function stepAmplified(page: Page): Promise<void> {
  const box = page.locator(AMPLIFIED).first()
  check('at +11 the slider has an Amplified box, off at first', await until(async () => (await countOf(page, AMPLIFIED)) === 1 && !(await box.isChecked()), 15_000))
  await box.click()
  check('ticked, the slider says amplified', await until(async () => ((await page.textContent(UPGRADE_LABEL)) ?? '').includes('amplified'), 10_000), (await page.textContent(UPGRADE_LABEL)) ?? '')
  await page.locator(VIEW).evaluate((el) => el.scrollTo(0, 0))
  await shoot(page, '7-amplified-slider')
  const said = await hoverDetails(page, 'CHEST')
  check('a slot\'s hover says both are at +11, amplified (behind Details)', said.includes('Both at +11, amplified (the slider)'), said.slice(-160))
  await shoot(page, '8-amplified-hover')
  await page.mouse.move(5, 5)
}

async function stepAmplifiedKept(page: Page): Promise<void> {
  const box = page.locator(AMPLIFIED).first()
  check('after a relaunch the Amplified box is still ticked (eq.gear.upgrade)', await until(async () => (await countOf(page, AMPLIFIED)) === 1 && (await box.isChecked()), 15_000))
  await box.click()
  await until(async () => !((await page.textContent(UPGRADE_LABEL)) ?? '').includes('amplified'), 10_000)
}

async function stepAimsKept(page: Page, said: string): Promise<void> {
  check('after a relaunch the sheet still aims for the targets', await until(async () => (await summaryText(page)) === said, 20_000), `${said} / ${await summaryText(page)}`)
  await page.click('[data-testid="bis-mode-tier"]', { timeout: 15_000 })
  await until(async () => (await countOf(page, SUMMARY)) === 0, 15_000)
}

async function stepPutBack(page: Page, name: string): Promise<void> {
  check('the excluded item is still off the sheet', (await headItem(page)) !== name)
  await page.click(EXCLUDED, { timeout: 15_000 })
  check('the Excluded chip lists it by name', await until(async () => (await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? '', EXCLUDED_ROW)).includes(name), 10_000), name)
  await page.click('[data-testid="bis-excluded-back"]', { timeout: 15_000 })
  check('Put back returns it to the card and the chip goes', await until(async () => (await headItem(page)) === name && (await countOf(page, EXCLUDED)) === 0, 15_000))
}

async function stepRelaunch(page: Page): Promise<void> {
  check('after a relaunch the tab opens', await openTab(page))
  check('the edited board came back (eq.gear.tiers)', (await countOf(page, `${OFF_LANE} ${CHIP_AGI}`)) === 1)
  await page.click(RESET, { timeout: 15_000 })
  check('Reset brings the default back', await until(async () => (await countOf(page, EDITED)) === 0, 10_000))

  // `pinTrio` stored the BEST column in the Columns choice, so the header is drawn.
  await page.click('[data-testid="tab-gear"]', { timeout: 15_000 })
  const title = await settle(
    () => page.evaluate(() => document.querySelector('[data-col="BIS"]')?.getAttribute('title') ?? null),
    (t) => t !== null,
    { timeoutMs: 30_000 }
  )
  check('the Gear tab\'s BEST header says it reads the tier list', title !== null && title.includes('tier list'), String(title))
}

async function launchAndRun(log: ReturnType<typeof stageFixture>, userData: string, step: (page: Page) => Promise<void>, name: string): Promise<void> {
  const app = await launchOnFixture(log, { userData })
  APP = app.app
  try {
    const page = await mainWindow(app.app)
    await step(page)
    if (failures.length) await dumpArtifacts(page, `${name}-FAIL`)
  } finally {
    await app.close()
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const userData = makeUserData()
  const log = stageFixture('e2e-planner.log', { inventory: DUMP_FIXTURE })
  // A `/outputfile spellbook` export holding the shaman's Strength (SHM 46, STR +67), beside the executable as the
  // player's own would be. My buffs counts only the suggested buffs the character can cast now (spellSetUsable.ts):
  // with no export none counts, and the STR hover never says `Buffs:`. `stepBuffs` removes it again, so every later
  // step judges the sheet the fixture always gave (no buff counted).
  const book = join(log.installDir, 'Primitive_freeport-Spellbook.txt')
  writeFileSync(book, '46\tStrength\n')
  try {
    let excluded = ''
    let aimed = ''
    let swapped: Swapped = { chose: [], arranged: [] }
    let locked: Locked = {}
    const first = async (page: Page): Promise<void> => {
      await pinTrio(page)
      await stepFirstRun(page)
      await stepTradeable(page)
      await stepLockTipOverHover(page)
      await stepBuffs(page, () => rmSync(book, { force: true }))
      await stepManaChips(page, shoot)
      await stepManaHighest(page, shoot, openTab)
      await stepNextBestWords(page)
      await stepPacked(page)
      await stepLooted(page, (...lines) => log.append(...lines))
      await stepSkillModHover(page, shoot)
      excluded = await stepExclude(page)
      swapped = await stepSwap(page, shoot)
      aimed = await stepAims(page)
      await stepAmplified(page)
      locked = await stepLock(page)
    }
    const again = async (page: Page): Promise<void> => {
      check('after a relaunch the tab opens with the exclusion', await openTab(page))
      await stepLockKept(page, locked)
      await stepAmplifiedKept(page)
      await stepAimsKept(page, aimed)
      await stepSwapKept(page, swapped)
      await stepPutBack(page, excluded)
      await stepRelaunch(page)
    }
    await launchAndRun(log, userData, first, 'bis-sheet-first')
    await launchAndRun(log, userData, again, 'bis-sheet-relaunch')
  } finally {
    await removeUserData(userData)
    await log.dispose()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
