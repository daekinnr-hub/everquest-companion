/**
 * THE BEST IN SLOT PICKS REARRANGE (owner, 2026-12-13: *"items that are recommended for either Any slot can be swapped
 * with the recommendations for the other Any slot or for the slot(s) that the item would normally be equipped"*): the
 * steps bis-sheet.e2e.mts runs, kept here so the spec stays under the size ceiling. What is proven is the wiring: the
 * swap button's menu, a drag outlining only the cards it may go to and swapping on the drop, the total, the arrangement
 * kept across Hit my targets and back and a relaunch, and Reset arrangement. Which swaps are allowed and that the total
 * holds are unit-tested (tests/bisArrange.test.mts).
 */
import type { Page } from 'playwright-core'
import { check, countOf, settle } from './appHarness.mjs'

const VIEW = '[data-testid="bis-view"]'

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

/** The Any slots' items as the sheet chose them, and as the player arranged them. */
export interface Swapped {
  chose: string[]
  arranged: string[]
}

const cellItem = (page: Page, cell: string): Promise<string> =>
  page.evaluate((q) => document.querySelector(q)?.textContent?.trim() ?? '', `[data-testid="bis-cell"][data-cell="${cell}"] [data-testid="bis-cell-item"]`)
const boardTotal = async (page: Page): Promise<string> => /board total (-?[\d.]+)/.exec((await page.textContent('[data-testid="bis-summary"]')) ?? '')?.[1] ?? ''
const SWAP_RESET = '[data-testid="bis-arrange-reset"]'

/** The cells a card's swap button offers, its menu closed again. */
async function swapMenuTargets(page: Page, cell: string): Promise<string[]> {
  await page.click(`[data-testid="bis-cell"][data-cell="${cell}"] [data-testid="bis-swap"]`, { timeout: 15_000 })
  await page.waitForSelector('[data-testid="bis-swap-target"]', { timeout: 10_000 })
  const cells = await page.evaluate(() => [...document.querySelectorAll('[data-testid="bis-swap-target"]')].map((el) => el.getAttribute('data-cell') ?? ''))
  await page.keyboard.press('Escape')
  await until(async () => (await countOf(page, '[data-testid="bis-swap-target"]')) === 0, 5_000)
  return cells
}

/**
 * THE SWAP MENU IS NEVER UNDER THE HOVER (owner, 2026-12-14: "I can't select swap because the hover keeps appearing
 * ontop"). The card hovered until its compare shows, then its swap button: the menu opens, the hover is gone, and the
 * menu's first item is what the pointer would hit. Leaves the menu open.
 */
async function expectMenuOverHover(page: Page, cell: string): Promise<void> {
  const at = `[data-testid="bis-cell"][data-cell="${cell}"]`
  await page.locator(at).hover({ position: { x: 40, y: 30 } })
  const shown = await until(async () => (await countOf(page, '[data-testid="bis-compare"]')) > 0, 10_000)
  await page.click(`${at} [data-testid="bis-swap"]`, { timeout: 15_000 })
  await page.waitForSelector('[data-testid="bis-swap-target"]', { timeout: 10_000 })
  const gone = await until(async () => (await countOf(page, '[data-testid="bis-compare"]')) === 0, 5_000)
  check(`${cell}'s hover opens on the card`, shown)
  check(`with ${cell}'s swap menu open its hover is shut`, gone)
  const onTop = await page.evaluate(() => {
    const item = document.querySelector('[data-testid="bis-swap-target"]')
    if (item === null) return false
    const r = item.getBoundingClientRect()
    return item.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
  })
  check('…and its first item is what a click there hits', onTop)
}

/** What a swap of ANY1 must show: the two items traded, the total the same or the line saying why. */
async function expectSwapped(page: Page, how: string, [a, b]: readonly [string, string], [itemA, itemB, total]: readonly [string, string, string]): Promise<void> {
  const ok = await until(async () => (await cellItem(page, a)) === itemB && (await cellItem(page, b)) === itemA, 15_000)
  check(`${how}: ${a} and ${b} trade items`, ok, `${a} ${await cellItem(page, a)}, ${b} ${await cellItem(page, b)}`)
  const line = (await page.textContent('[data-testid="bis-summary"]')) ?? ''
  check(`${how}: the board total stays, or the line says why it moved`, (await boardTotal(page)) === total || line.includes('your arrangement'), `${total} / ${line}`)
  check(`${how}: Reset arrangement is offered`, (await countOf(page, SWAP_RESET)) === 1)
}

/** The drag `stepSwap` makes: the Any card, the cells its swap button offers, and the one it goes to. */
async function dragPlan(page: Page): Promise<{ from: string; offered: string[]; next: string }> {
  for (const [from, other] of [['ANY1', 'ANY2'], ['ANY2', 'ANY1']] as const) {
    const offered = await swapMenuTargets(page, from)
    const next = offered.find((c) => c !== other)
    if (next !== undefined) return { from, offered, next }
  }
  return { from: 'ANY1', offered: await swapMenuTargets(page, 'ANY1'), next: 'ANY2' }
}

/**
 * THE PICKS REARRANGE (owner, 2026-12-13: *"they should be able to be rearranged between those slots in any combination"*).
 * ANY1 and ANY2 through ANY1's swap button, then an Any card dragged onto another card it can trade with. Answers the Any
 * slots' items as the sheet chose them and as arranged, for the relaunch step.
 */
export async function stepSwap(page: Page, shoot: (page: Page, name: string) => Promise<void>): Promise<Swapped> {
  await page.locator(VIEW).evaluate((el) => el.scrollTo(0, 0))
  const [one, two, total] = [await cellItem(page, 'ANY1'), await cellItem(page, 'ANY2'), await boardTotal(page)]
  const chose = [one, two]
  const targets = await swapMenuTargets(page, 'ANY1')
  check('ANY1\'s swap button lists ANY2 and never Ammo', targets.includes('ANY2') && !targets.includes('AMMO'), targets.join(' '))
  await expectMenuOverHover(page, 'ANY1')
  await page.click('[data-testid="bis-swap-target"][data-cell="ANY2"]', { timeout: 10_000 })
  await expectSwapped(page, 'the swap menu', ['ANY1', 'ANY2'], [one, two, total])
  // Drag: an Any card onto a target other than the other Any slot (a drag back would only undo the swap and leave no
  // arrangement for the relaunch step): ANY1 (now the old ANY2 item) first, else ANY2. Since Celestial Fists swing in
  // empty hands (2026-12-18) the trio's sheet leaves Secondary empty, so the shield in ANY1 has no Secondary pick to
  // trade with, and the breastplate in ANY2 goes to Chest instead. Both failing, ANY1 back onto ANY2 as before.
  const { from, offered, next } = await dragPlan(page)
  const [now, there, total2] = [await cellItem(page, from), await cellItem(page, next), await boardTotal(page)]
  const card = (c: string): string => `[data-testid="bis-cell"][data-cell="${c}"]`
  // A drag in progress: the cards it may go to are outlined, and no other.
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer())
  await page.dispatchEvent(card(from), 'dragstart', { dataTransfer })
  const drops = await settle(() => page.evaluate(() => [...document.querySelectorAll('[data-testid="bis-cell"][data-drop]')].map((el) => el.getAttribute('data-cell') ?? '')), (d) => d.length > 0, { timeoutMs: 5_000 })
  check('a dragged card outlines exactly the cards its swap button offers', drops.length > 0 && drops.join(' ') === offered.join(' '), `${drops.join(' ')} / ${offered.join(' ')}`)
  await page.locator(card(next)).scrollIntoViewIfNeeded()
  await shoot(page, 'swap-1-dragging')
  if (from === 'ANY1') {
    await page.dispatchEvent(card(from), 'dragend')
    await page.dragAndDrop(card(from), card(next), { sourcePosition: { x: 12, y: 8 }, targetPosition: { x: 12, y: 8 } })
  } else {
    // ANY2 to Chest is the length of the one-column sheet: a pointer drag would have to scroll mid-drag, which Chromium's
    // drag and drop does not follow. The drop is dispatched on the card instead (the same handlers).
    await page.dispatchEvent(card(next), 'dragover', { dataTransfer })
    await page.dispatchEvent(card(next), 'drop', { dataTransfer })
    await page.dispatchEvent(card(from), 'dragend', { dataTransfer })
  }
  await expectSwapped(page, `a drag of ${from} onto ${next}`, [from, next], [now, there, total2])
  await page.locator(card(next)).scrollIntoViewIfNeeded()
  await page.mouse.move(5, 5)
  await shoot(page, 'swap-2-after')
  return { chose, arranged: [await cellItem(page, 'ANY1'), await cellItem(page, 'ANY2')] }
}

/** After Hit my targets and back and a relaunch the arrangement stands; Reset arrangement puts the sheet's own back. */
export async function stepSwapKept(page: Page, { chose, arranged }: Swapped): Promise<void> {
  const any = async (): Promise<string[]> => [await cellItem(page, 'ANY1'), await cellItem(page, 'ANY2')]
  check('after a relaunch the arrangement stands', await until(async () => (await any()).join('|') === arranged.join('|'), 20_000), `${(await any()).join(' | ')} / ${arranged.join(' | ')}`)
  await page.click(SWAP_RESET, { timeout: 15_000 })
  check('Reset arrangement puts the sheet\'s own Any slots back, and goes', await until(async () => (await any()).join('|') === chose.join('|') && (await countOf(page, SWAP_RESET)) === 0, 15_000), (await any()).join(' | '))
}
