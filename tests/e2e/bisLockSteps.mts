/**
 * THE LOCK ON THE BEST IN SLOT SHEET (owner, 2026-12-14: *"lets add a Lock icon on each suggestion (primary and the 5
 * next bests) so someone can say no, i want this item always in this slot"* and *"also if their item isn't in the top 5
 * comparison to lock, a "lock worn" button"*): the steps bis-sheet.e2e.mts runs, kept here so the spec stays under the
 * size ceiling. What is proven is the wiring: a Next best row's lock makes it the pick, with the lock on and what it
 * gave up still listed; "Lock worn" is offered only where the worn item is neither the pick nor a Next best row, and
 * makes it the pick; the toolbar's "Locked (n)" chip counts them (owner, 2026-12-15) and its Unlock all clears them; both
 * locks survive a relaunch and unlocking gives the sheet's own picks back. What a lock does to
 * the rest of the loadout (Lore, a two-hander, haste, the caps pass, Hit my targets) is unit-tested
 * (tests/bisLock.test.mts).
 */
import type { Page } from 'playwright-core'
import { check, countOf, settle } from './appHarness.mjs'

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

const card = (cell: string): string => `[data-testid="bis-cell"][data-cell="${cell}"]`
const NEXT = '[data-testid="bis-cell-next"]'
const ROW = '[data-testid="bis-next-row"]'
const PICK_LOCK = '[data-testid="bis-item-line"] [data-testid="bis-lock"]'
const LOCK_WORN = '[data-testid="bis-lock-worn"]'
const CHIP = '[data-testid="bis-locked"]'

/** The Locked chip's count, 0 when it is not drawn. */
const chipCount = async (page: Page): Promise<number> =>
  Number(/\((\d+)\)/.exec((await countOf(page, CHIP)) === 0 ? '' : ((await page.textContent(CHIP)) ?? ''))?.[1] ?? 0)

/** The cells whose lock this spec sets: one by a Next best row, one by Lock worn, each with the pick it had before. */
export interface Locked {
  row?: { cell: string; item: string; before: string }
  worn?: { cell: string; item: string; before: string }
}

const pickName = (page: Page, cell: string): Promise<string> =>
  page.evaluate((q) => document.querySelector(q)?.textContent?.trim() ?? '', `${card(cell)} [data-testid="bis-cell-item"]`)
const pickLocked = async (page: Page, cell: string): Promise<boolean> => (await countOf(page, `${card(cell)} ${PICK_LOCK}[data-locked="true"]`)) === 1
const rowNames = (page: Page, cell: string): Promise<string[]> =>
  page.evaluate((q) => [...document.querySelectorAll(q)].map((r) => r.querySelector('[data-testid="bis-next-name"] > div')?.firstChild?.textContent?.trim() ?? ''), `${card(cell)} ${ROW}`)

/** Opens or closes a card with a click on its label corner, and waits for its Next best list to come or go. */
async function setOpen(page: Page, cell: string, open: boolean): Promise<boolean> {
  const c = page.locator(card(cell))
  await c.scrollIntoViewIfNeeded()
  if ((await countOf(page, `${card(cell)} ${NEXT}`)) > 0 !== open) await c.click({ position: { x: 12, y: 8 } })
  return until(async () => (await countOf(page, `${card(cell)} ${NEXT}`)) > 0 === open, 10_000)
}

/**
 * Lock worn on every card with a worn item: never offered where the worn item is the pick or a Next best row; offered on
 * at least one card. Answers the first card that offers it (HEAD left out: its pick was excluded earlier in the spec).
 */
async function lockWornRule(page: Page): Promise<string | undefined> {
  const cells = await page.evaluate(() => [...document.querySelectorAll('[data-testid="bis-cell"][data-worn]')].map((el) => el.getAttribute('data-cell') ?? ''))
  let offered: string | undefined
  const wrong: string[] = []
  for (const cell of cells.filter((c) => c !== 'HEAD' && c !== 'AMMO')) {
    if (!(await setOpen(page, cell, true))) continue
    const pickWorn = (await countOf(page, `${card(cell)} [data-testid="bis-cell-item"]`)) > 0 && (await countOf(page, `${card(cell)}[data-differs]`)) === 0
    const rowWorn = (await countOf(page, `${card(cell)} ${ROW}[data-worn]`)) > 0
    const shown = (await countOf(page, `${card(cell)} ${LOCK_WORN}`)) === 1
    if (shown && (pickWorn || rowWorn)) wrong.push(cell)
    if (shown && offered === undefined) offered = cell
    await setOpen(page, cell, false)
  }
  check('"Lock worn" is never offered where the worn item is the pick or a Next best row', wrong.length === 0, wrong.join(' '))
  check('…and is offered where the worn item is neither', offered !== undefined, cells.join(' '))
  return offered
}

/** Locks the first Next best row of the first plain card that has one: it becomes the pick, the lock on, the old pick still listed. */
async function lockRow(page: Page, avoid: string | undefined): Promise<Locked['row']> {
  for (const cell of ['FEET', 'HANDS', 'LEGS', 'BACK', 'ARMS', 'WAIST', 'NECK', 'SHOULDERS', 'FACE'].filter((c) => c !== avoid)) {
    if (!(await setOpen(page, cell, true))) continue
    const [item] = await rowNames(page, cell)
    if (item === undefined || item === '') {
      await setOpen(page, cell, false)
      continue
    }
    const before = await pickName(page, cell)
    await page.locator(`${card(cell)} ${ROW}`).first().locator('[data-testid="bis-lock"]').click({ timeout: 10_000 })
    const took = await until(async () => (await pickName(page, cell)) === item && (await pickLocked(page, cell)), 20_000)
    check(`a Next best row's lock makes it ${cell}'s pick, its lock on`, took, `${before} -> ${await pickName(page, cell)}, wanted ${item}`)
    check('…and what it gave up is still on the Next best list', (await rowNames(page, cell)).includes(before), (await rowNames(page, cell)).join(' | '))
    await setOpen(page, cell, false)
    return { cell, item, before }
  }
  check('some plain card has a Next best row to lock', false)
  return undefined
}

/** Lock worn on the card that offers it: the worn item becomes the pick, the card no longer amber, its lock on. */
async function lockWorn(page: Page, cell: string): Promise<Locked['worn']> {
  await setOpen(page, cell, true)
  const before = await pickName(page, cell)
  await page.click(`${card(cell)} ${LOCK_WORN}`, { timeout: 10_000 })
  const took = await until(async () => (await countOf(page, `${card(cell)}[data-differs]`)) === 0 && (await pickLocked(page, cell)), 20_000)
  check(`Lock worn puts the worn item in ${cell}, its lock on`, took, `${before} -> ${await pickName(page, cell)}`)
  check('…and the button goes', (await countOf(page, `${card(cell)} ${LOCK_WORN}`)) === 0)
  const item = await pickName(page, cell)
  await setOpen(page, cell, false)
  return { cell, item, before }
}

export async function stepLock(page: Page): Promise<Locked> {
  await page.mouse.move(5, 5)
  check('no lock yet: the toolbar has no Locked chip', (await countOf(page, CHIP)) === 0)
  const offered = await lockWornRule(page)
  const row = await lockRow(page, offered)
  const worn = offered === undefined ? undefined : await lockWorn(page, offered)
  const n = [row, worn].filter((l) => l !== undefined).length
  check(`the toolbar's Locked chip counts the ${String(n)} locks`, await until(async () => (await chipCount(page)) === n, 10_000), String(await chipCount(page)))
  return { row, worn }
}

/**
 * After a relaunch both locks hold; unlocking each, the last set first (its `before` was read with the other in place),
 * gives the sheet's own pick back, so the later steps see the sheet as before: the Lock worn one by its card's lock, the
 * last one by the Locked chip's Unlock all, after its list has named the item and its slot.
 */
export async function stepLockKept(page: Page, locked: Locked): Promise<void> {
  const all = [locked.worn, locked.row].filter((l) => l !== undefined)
  check(`after a relaunch the Locked chip still counts ${String(all.length)}`, await until(async () => (await chipCount(page)) === all.length, 30_000), String(await chipCount(page)))
  for (const [i, l] of all.entries()) {
    const kept = await until(async () => (await pickName(page, l.cell)) === l.item && (await pickLocked(page, l.cell)), 30_000)
    check(`after a relaunch ${l.cell} still holds its locked item, the lock on (eq.gear.bisLocked)`, kept, `${await pickName(page, l.cell)} / ${l.item}`)
    if (i === all.length - 1) await unlockAll(page, l)
    else {
      await page.locator(card(l.cell)).scrollIntoViewIfNeeded()
      await page.click(`${card(l.cell)} ${PICK_LOCK}`, { timeout: 10_000 })
    }
    const back = await until(async () => (await pickName(page, l.cell)) === l.before && !(await pickLocked(page, l.cell)), 20_000)
    check(`unlocking ${l.cell} gives the sheet's own pick back`, back, `${await pickName(page, l.cell)} / ${l.before}`)
    check(`…and the Locked chip counts ${String(all.length - 1 - i)}`, await until(async () => (await chipCount(page)) === all.length - 1 - i, 10_000), String(await chipCount(page)))
  }
}

/** The Locked chip's list names the last lock and its slot; Unlock all clears it. */
async function unlockAll(page: Page, l: NonNullable<Locked['row']>): Promise<void> {
  await page.locator(CHIP).scrollIntoViewIfNeeded()
  await page.click(CHIP, { timeout: 10_000 })
  const row = await settle(() => page.textContent('[data-testid="bis-locked-row"]').catch(() => ''), (t) => (t ?? '') !== '', { timeoutMs: 10_000 })
  check("the Locked chip's list names the item and its slot", (row ?? '').includes(l.item) && (row ?? '').toUpperCase().includes(l.cell), row ?? '')
  await page.click('[data-testid="bis-locked-all"]', { timeout: 10_000 })
}
