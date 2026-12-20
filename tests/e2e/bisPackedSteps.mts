// bisPackedSteps.mts: the Best in slot sheet's width steps that bis-sheet.e2e.mts runs at several window widths, cut to
// what each width can show (audit 2026-12-14, row 11; owner, 2026-12-15: "it should only take seconds to check a few
// widths"): a resize that waits for the layout instead of 600 ms, the names check once in the narrowest card, and Hit
// my targets at the narrow widths its bug was reported at, back on the tier board by condition instead of 500 ms.

import type { ElectronApplication, Page } from 'playwright-core'
import { check, countOf, settle, settleGone, settleStable } from './appHarness.mjs'
import { expectNamesOnOneLine, expectNoForcedSidewaysScroll, expectNoSidewaysScroll } from './pageGuards.mjs'

const VIEW = '[data-testid="bis-view"]'
const CELL = '[data-testid="bis-cell"]'
const CELL_ITEM = '[data-testid="bis-cell-item"]'

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

/** Every card's box, rounded: the grid at rest reads the same three times in a row. */
const cardRects = (page: Page): Promise<number[][]> =>
  page.evaluate(
    (q) =>
      Array.from(document.querySelectorAll<HTMLElement>(`${q} [data-grid-item]`)).map((el) => {
        const r = el.getBoundingClientRect()
        return [r.left, r.top, r.width, r.height].map(Math.round)
      }),
    VIEW
  )

/**
 * The window's content to `width` x `height`, then the layout at rest: the page's viewport at the new size, then the
 * cards' boxes unchanged over three reads (the grid re-packs from a ResizeObserver after the viewport moves). Was a
 * flat 600 ms, 15 times a run.
 */
export async function resizeContent(app: ElectronApplication, page: Page, width: number, height = 900): Promise<void> {
  const win = await app.browserWindow(page)
  const want = await win.evaluate(
    (w, [wd, ht]) => {
      w.setContentSize(wd, ht)
      const c = w.getContentBounds()
      const zoom = w.webContents.getZoomFactor()
      return { w: c.width / zoom, h: c.height / zoom }
    },
    [width, height] as const
  )
  await settle(
    () => page.evaluate(() => [window.innerWidth, window.innerHeight]),
    ([w, h]) => Math.abs(w - want.w) <= 1 && Math.abs(h - want.h) <= 1,
    { timeoutMs: 10_000 }
  )
  await settleStable(() => cardRects(page), { timeoutMs: 10_000 })
}

/** The width of a card at the window's present width. */
export const cardWidth = (page: Page): Promise<number> => page.evaluate((q) => document.querySelector(q)?.getBoundingClientRect().width ?? 0, CELL)

/** Every card opened in turn: its item name and its Next best names each on one line beside their buttons. */
async function expectNamesInEveryCard(page: Page, w: number, keys: readonly string[]): Promise<void> {
  let names = 0
  let widest = { text: '', px: 0 }
  for (const key of keys) {
    const q = `[data-testid="bis-cell"][data-cell="${key}"]`
    const card = page.locator(q)
    await card.scrollIntoViewIfNeeded()
    await card.click({ position: { x: 12, y: 8 } })
    await until(async () => (await countOf(page, `${q} [data-testid="bis-cell-next"]`)) > 0, 10_000)
    const r = await expectNamesOnOneLine(page, q, `Best in slot at ${String(w)} px, ${key} open`)
    names += r.seen
    if (r.px > widest.px) widest = { text: r.widest, px: r.px }
    await card.click({ position: { x: 12, y: 8 } })
    await until(async () => (await countOf(page, '[data-testid="bis-cell-next"]')) === 0, 10_000)
  }
  check(`[${String(w)} px] names read in every card`, names > keys.length, String(names))
  const min = await page.getAttribute('[data-testid="bis-cells"]', 'data-grid-cols-min')
  const card = Math.round(await cardWidth(page))
  console.log(`  info [${String(w)} px] least card width ${min ?? '?'} px, cards ${String(card)} px; widest name "${widest.text}" ${widest.px.toFixed(0)} px`)
}

/**
 * THE NAMES CHECK RUNS ONCE, IN THE NARROWEST CARD. Every card holds the same names at every window width and only the
 * card's width changes, so a name that sits on one line beside its buttons in the narrowest card does so in every
 * wider one. Measured 2026-12-15: cards 544 px at 1280, 428 at 1600, 492 at 2228 (the grid's columns widen and
 * multiply in steps). Opening all 23 cards at each of the three widths cost 69 open/close cycles for that one property.
 * `cardPx`: the card width measured at each window width the check could run at.
 */
export async function namesAtNarrowestCard(app: ElectronApplication, page: Page, cardPx: ReadonlyMap<number, number>, keys: readonly string[]): Promise<void> {
  const [narrowest] = [...cardPx].reduce((a, b) => (b[1] < a[1] ? b : a), [0, Infinity])
  if (!check('the names check has a narrowest card to run in', narrowest > 0 && keys.length > 0, JSON.stringify([...cardPx]))) return
  console.log(`  info cards ${[...cardPx].map(([w, px]) => `${String(Math.round(px))} px at ${String(w)}`).join(', ')}: names read at ${String(narrowest)} px`)
  await resizeContent(app, page, narrowest)
  await page.evaluate(() => document.querySelector('[data-testid="bis-cells"]')?.scrollIntoView({ block: 'start' }))
  await expectNamesInEveryCard(page, narrowest, keys)
  // The pointer leaves the last card and its hover compare closes: the next step resizes the window, and a compare
  // left open under the pointer reads as sideways scroll while its popper is still placing itself (seen 2026-12-15,
  // "Worn: …" 4 px over at 1000 px).
  await page.mouse.move(5, 5)
  await settleGone(page, '[data-testid="bis-compare"]', { timeoutMs: 5_000 })
}

/** The item each card names, card by card: Hit my targets' picks, or the tier board's. */
const cardPicks = (page: Page): Promise<string> =>
  page.evaluate(
    ([cell, item]) =>
      Array.from(document.querySelectorAll(cell))
        .map((c) => `${c.getAttribute('data-cell') ?? ''}=${c.querySelector(item)?.textContent?.trim() ?? ''}`)
        .join('|'),
    [CELL, CELL_ITEM] as const
  )

/** Hit my targets runs at these window widths only: its bug "shifted the whole page at 1000-1100 px". */
export const AIMS_WIDTHS: readonly number[] = [1000, 1280]

/**
 * Hit my targets with a set picked: the target inputs and their notes widen the totals table, which scrolls in its own
 * box (it shifted the whole page at 1000-1100 px before; the table only gains room as the window widens). Then back on
 * the tier board. `shoot` takes the 1000 px picture when pictures are on.
 */
export async function stepHitTargetsAt(page: Page, w: number, shoot: (name: string) => Promise<void>): Promise<void> {
  const byTier = await cardPicks(page)
  await page.click('[data-testid="bis-mode-aims"]', { timeout: 15_000 })
  await page.click('[data-testid="bis-aims-everything"]', { timeout: 15_000 })
  await until(async () => (await countOf(page, '[data-testid^="bis-aim-note-"]')) > 0, 30_000)
  // The page at rest, not mid-click: a button's ripple circle is wider than the button while it fades (~550 ms), so
  // the forced-scroll guard read the Hit my targets toggle's ripple span as 4 px of sideways scroll whenever the
  // notes came quickly (measured 2026-12-14: MuiTouchRipple-root in bis-mode-aims, 114 px wide, 118 px of content).
  await page.mouse.move(5, 5)
  await settleGone(page, `${VIEW} .MuiTouchRipple-child`, { timeoutMs: 5_000 })
  await expectNoSidewaysScroll(page, [VIEW], `Best in slot at ${String(w)} px, Hit my targets`)
  await expectNoForcedSidewaysScroll(page, VIEW, `Best in slot at ${String(w)} px, Hit my targets`)
  if (w === 1000) {
    await page.locator('[data-testid="bis-totals"]').scrollIntoViewIfNeeded()
    await shoot('bisaligned-page-1000-aims')
  }
  await page.click('[data-testid="bis-aims-clear"]', { timeout: 15_000 })
  await page.click('[data-testid="bis-mode-tier"]', { timeout: 15_000 })
  // Back on the tier board: the toggle says so, the aim notes are gone and every card names its tier pick again.
  // Was a flat 500 ms.
  const back = await settle(
    async () => ({
      tier: await countOf(page, '[data-testid="bis-mode-tier"][aria-pressed="true"]'),
      notes: await countOf(page, '[data-testid^="bis-aim-note-"]'),
      picks: await cardPicks(page)
    }),
    (r) => r.tier === 1 && r.notes === 0 && r.picks === byTier,
    { timeoutMs: 15_000 }
  )
  check(`[${String(w)} px] back on the tier board, every card names its tier pick again`, back.tier === 1 && back.notes === 0 && back.picks === byTier, `${String(back.notes)} notes`)
}
