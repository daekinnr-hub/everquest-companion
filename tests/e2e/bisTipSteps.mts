/**
 * A BUTTON'S TOOLTIP IS NEVER UNDER THE COMPARE (owner, 2026-12-15, a ring card with the pointer on the lock: "sometimes
 * the hover text appears behind the comparison"): the steps bis-sheet.e2e.mts runs, kept here so the spec stays under the
 * size ceiling. On a card's pick and on a Next best row: the compare opens on the item, the pointer goes onto the lock,
 * the compare shuts (lib/quietHover.tsx), the lock's tooltip shows and is what the window draws at its own centre
 * (elementFromPoint), and its layer is above the compare's (theme.ts `wordTipsOnTop`, unit-tested in
 * tests/tooltipLayer.test.mts). No fixed waits: each step waits on what it expects to see.
 */
import type { Locator, Page } from 'playwright-core'
import { check, countOf, settle, settleGone } from './appHarness.mjs'

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

const COMPARE = '[data-testid="bis-compare"]'
const LOCK_WORDS = 'Lock: always put this item in this slot'

/** The open compare's popper layer, or null when none is open. */
const compareLayer = (page: Page): Promise<string | null> =>
  page.evaluate((q) => {
    const el = document.querySelector(q)?.closest('.MuiTooltip-popper')
    return el ? getComputedStyle(el).zIndex : null
  }, COMPARE)

/** The lock's tooltip: whether one shows, whether it is what the window draws at its centre, and its layer. */
const lockTip = (page: Page): Promise<{ shown: boolean; top: boolean; layer: string }> =>
  page.evaluate((words) => {
    const tip = [...document.querySelectorAll('.MuiTooltip-popper')].find((el) => (el.textContent ?? '').includes(words))
    if (tip === undefined) return { shown: false, top: false, layer: '' }
    const r = tip.getBoundingClientRect()
    return { shown: r.width > 0, top: tip.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), layer: getComputedStyle(tip).zIndex }
  }, LOCK_WORDS)

/** Hovers `item` until its compare opens, then `lock`: the compare shuts and the lock's tooltip stands on top. */
async function expectLockTipAlone(page: Page, item: Locator, lock: Locator, label: string): Promise<void> {
  // From no compare at all, so the one that opens is this item's (a card opened by a click may have its own up).
  await page.mouse.move(5, 5)
  await settleGone(page, COMPARE, { timeoutMs: 5_000 })
  await item.hover()
  const opened = await until(async () => (await countOf(page, COMPARE)) > 0, 10_000)
  const under = await compareLayer(page)
  check(`[${label}] the compare opens on the item`, opened)
  await lock.hover()
  const alone = await until(async () => (await countOf(page, COMPARE)) === 0 && (await lockTip(page)).shown, 10_000)
  const tip = await lockTip(page)
  check(`[${label}] with the pointer on the lock the compare is shut and the lock's tooltip shows`, alone, `${String(await countOf(page, COMPARE))} compare(s), tip ${JSON.stringify(tip)}`)
  check(`[${label}] …and the tooltip is what the window draws at its centre`, tip.top, JSON.stringify(tip))
  check(`[${label}] …on a layer above the compare's`, under !== null && Number(tip.layer) > Number(under), `${tip.layer} over ${String(under)}`)
  await page.mouse.move(5, 5)
  await until(async () => (await countOf(page, COMPARE)) === 0 && !(await lockTip(page)).shown, 5_000)
}

/** The first card with a pick and a lock, its pick and then its first Next best row. Leaves the card closed. */
export async function stepLockTipOverHover(page: Page): Promise<void> {
  const cell = await page.evaluate(() => document.querySelector('[data-testid="bis-cell"] [data-testid="bis-item-line"] [data-testid="bis-lock"]')?.closest('[data-testid="bis-cell"]')?.getAttribute('data-cell') ?? '')
  if (!check('a card has a pick with a lock', cell !== '')) return
  const card = `[data-testid="bis-cell"][data-cell="${cell}"]`
  await page.locator(card).scrollIntoViewIfNeeded()
  const line = page.locator(`${card} [data-testid="bis-item-line"]`)
  await expectLockTipAlone(page, line.locator('[data-testid="bis-cell-item"]'), line.locator('[data-testid="bis-lock"]'), `${cell} pick`)
  await page.locator(card).click({ position: { x: 12, y: 8 } })
  const row = `${card} [data-testid="bis-next-row"]`
  if (!(await until(async () => (await countOf(page, row)) > 0, 10_000))) {
    check(`${cell} opens on its Next best rows`, false)
    return
  }
  const first = page.locator(row).first()
  await expectLockTipAlone(page, first.locator('[data-testid="bis-next-name"]'), first.locator('[data-testid="bis-lock"]'), `${cell} Next best row`)
  await page.locator(card).click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) === 0, 10_000)
}
