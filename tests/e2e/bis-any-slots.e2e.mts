/**
 * THE TWO ANY SLOTS ON THE BEST IN SLOT SHEET (owner, 2026-12-17, two screenshots: ANY SLOT 1 and ANY SLOT 2 both
 * recommending Shield of Rainbow Hues, "the app should compare like for like, or let me move the suggestions for the any
 * slots or something. it's recommending 2 of these and it won't show me the blood"). His export wears Shield of Rainbow
 * Hues +10 in the first Any Slot row and Blood's Unity +10 in the second, and holds no other shield.
 *
 * The committed `Primitive_freeport-Inventory.txt` dump is staged with its two Any Slot rows swapped for those two items
 * (no other copy of either in the dump), for a pinned WAR/MNK/SHM at +11, on a board of Resists alone (S), where the
 * shield is the best item for both Any slots. What is proven is the chain:
 *
 *   1. each Any card's hover compares against what is worn in THAT slot: Any 1 the shield, Any 2 Blood's Unity;
 *   2. a plain item the character holds once is not the pick of both Any slots, and its one copy is the pick of the
 *      slot it is worn in (the copy rule and the worn side are unit-tested, tests/bisAnySlots.test.mts);
 *   3. the two Any cards trade their picks with the swap button, and the lock keeps the worn Blood's Unity in Any 2
 *      while the sheet fills Any 1 (tests/bisLock.test.mts, tests/bisArrange.test.mts pin the rules).
 *
 * Run: `npm run test:e2e -- bis-any-slots`. Set `EQ_E2E_SHOTS=<folder>` for pictures.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, note, reportRun, settle } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'
import { uniformBoard } from '../../src/shared/planner/tierChips'

const NAV = '[data-testid="nav-gear"]'
const TAB = '[data-testid="tab-bis"]'
const VIEW = '[data-testid="bis-view"]'
const CELL = '[data-testid="bis-cell"]'
const COMPARE = '[data-testid="bis-compare"]'
const SHIELD = 'Shield of Rainbow Hues'
const BLOOD = "Blood's Unity"
/** Resists in S and every other chip Unassigned: on this board the shield (+20 to five resists) tops both Any slots. */
const BOARD = { ...uniformBoard('Off'), RESISTS: 'S' }

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })
const card = (cell: string): string => `${CELL}[data-cell="${cell}"]`

let APP: ElectronApplication | null = null

/** A picture of the hidden window (capturePage, as bis-sheet.e2e.mts takes them). */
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

/** The committed dump with its two Any Slot rows holding the owner's shield and Blood's Unity, in his order. */
function ownersAnySlots(dump: string): string {
  const rows = dump.split(/\r?\n/)
  let n = 0
  const out = rows.map((line) => {
    if (!line.startsWith('Any Slot\t')) return line
    n++
    return n === 1 ? `Any Slot\t${SHIELD} +10\t11644\t1\t11` : `Any Slot\t${BLOOD} +10\t181103\t1\t11`
  })
  if (n !== 2) throw new Error(`e2e: the dump has ${String(n)} Any Slot rows, not two`)
  return out.join('\r\n')
}

async function openTab(page: Page): Promise<boolean> {
  await page.waitForSelector(NAV, { timeout: 60_000 })
  await page.evaluate((board) => {
    localStorage.setItem('eq.gear.classes', JSON.stringify({ '*': ['WAR', 'MNK', 'SHM'] }))
    localStorage.setItem('eq.gear.upgrade', JSON.stringify({ full: 11, fraction: 0 }))
    localStorage.setItem('eq.gear.tiers', JSON.stringify({ board }))
  }, BOARD)
  await page.reload()
  await page.waitForSelector(NAV, { timeout: 60_000 })
  await page.click(NAV, { timeout: 15_000 })
  if (!(await until(async () => (await countOf(page, TAB)) === 1, 30_000))) return false
  await page.click(TAB, { timeout: 15_000 })
  return until(async () => (await countOf(page, VIEW)) === 1 && (await countOf(page, CELL)) === 23, 60_000)
}

const pickName = (page: Page, cell: string): Promise<string> =>
  page.evaluate((q) => document.querySelector(q)?.textContent?.trim() ?? '', `${card(cell)} [data-testid="bis-cell-item"]`)
const cardText = (page: Page, cell: string): Promise<string> => page.evaluate((q) => document.querySelector(q)?.textContent ?? '', card(cell))

/** Hovers a card and answers its compare's text. */
async function hoverText(page: Page, cell: string): Promise<string> {
  await page.mouse.move(5, 5)
  await until(async () => (await countOf(page, COMPARE)) === 0, 5_000)
  await page.locator(card(cell)).scrollIntoViewIfNeeded()
  await page.locator(card(cell)).hover({ position: { x: 40, y: 8 } })
  return settle(
    () => page.evaluate((q) => document.querySelector(q)?.textContent ?? '', COMPARE),
    (t) => t.includes('Worn:') || t.includes('Nothing worn'),
    { timeoutMs: 10_000 }
  )
}

/** The worn line of a hover: the name after "Worn:" up to its +N. */
const wornOf = (text: string): string => /Worn:\s*(.+?) \+\d+/.exec(text)?.[1] ?? ''

async function stepWornPerSlot(page: Page, tag: string): Promise<void> {
  const any1 = await hoverText(page, 'ANY1')
  check('Any 1\'s hover compares against the shield worn there', wornOf(any1) === SHIELD, any1.slice(0, 160))
  await shoot(page, `${tag}-any1-hover`)
  const any2 = await hoverText(page, 'ANY2')
  check('Any 2\'s hover compares against Blood\'s Unity worn there', wornOf(any2) === BLOOD, any2.slice(0, 160))
  await shoot(page, `${tag}-any2-hover`)
  await page.mouse.move(5, 5)
}

async function stepOneShield(page: Page): Promise<string[]> {
  const picks = [await pickName(page, 'ANY1'), await pickName(page, 'ANY2')]
  note(`Any picks: ${picks.join(' / ')}; Any 2 card: ${(await cardText(page, 'ANY2')).slice(0, 120)}`)
  check('the shield held once is not the pick of both Any slots', picks.filter((p) => p === SHIELD).length < 2, picks.join(' / '))
  check('…and his one shield is the pick of Any 1, where he wears it (like for like)', picks[0] === SHIELD, picks.join(' / '))
  return picks
}

/** The swap button trades the two Any picks, and the same button trades them back. */
async function stepSwap(page: Page, picks: string[]): Promise<void> {
  const swap = async (): Promise<boolean> => {
    await page.click(`${card('ANY1')} [data-testid="bis-swap"]`, { timeout: 15_000 })
    await page.waitForSelector('[data-testid="bis-swap-target"][data-cell="ANY2"]', { timeout: 10_000 })
    await page.click('[data-testid="bis-swap-target"][data-cell="ANY2"]', { timeout: 10_000 })
    return true
  }
  if (!check('the two Any picks differ, so they can trade', picks[0] !== picks[1], picks.join(' / '))) return
  await swap()
  check('the swap button trades the two Any picks', await until(async () => (await pickName(page, 'ANY1')) === picks[1] && (await pickName(page, 'ANY2')) === picks[0], 10_000))
  await shoot(page, 'after-any-swapped')
  await swap()
  check('…and trades them back', await until(async () => (await pickName(page, 'ANY1')) === picks[0], 10_000))
}

/** Keep what is worn in Any 2: its worn row's lock (or Lock worn) puts Blood's Unity there, and Any 1 is filled around it. */
async function stepKeepWorn(page: Page): Promise<void> {
  if ((await pickName(page, 'ANY2')) === BLOOD) {
    note('Blood\'s Unity is already Any 2\'s pick')
    return
  }
  await page.locator(card('ANY2')).click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, `${card('ANY2')} [data-testid="bis-cell-next"]`)) > 0, 10_000)
  const worn = `${card('ANY2')} [data-testid="bis-next-row"][data-worn="true"] [data-testid="bis-lock"]`
  const target = (await countOf(page, worn)) > 0 ? worn : `${card('ANY2')} [data-testid="bis-lock-worn"]`
  if (!check('Any 2 offers a one-click lock on the worn item (its marked row, or Lock worn)', (await countOf(page, target)) > 0)) return
  await shoot(page, 'after-any2-open')
  await page.click(target, { timeout: 10_000 })
  check('locked, Blood\'s Unity is Any 2\'s pick', await until(async () => (await pickName(page, 'ANY2')) === BLOOD, 15_000), await pickName(page, 'ANY2'))
  check('…and Any 1 is filled with something else', (await pickName(page, 'ANY1')) !== BLOOD && (await pickName(page, 'ANY1')) !== '', await pickName(page, 'ANY1'))
  await page.mouse.move(5, 5)
  await shoot(page, 'after-any2-locked')
}

async function main(): Promise<void> {
  buildIfStale()
  const userData = makeUserData()
  const log = stageFixture('e2e-planner.log', { inventory: 'Primitive_freeport-Inventory.txt' })
  const dump = join(log.installDir, 'Primitive_freeport-Inventory.txt')
  writeFileSync(dump, ownersAnySlots(readFileSync(dump, 'utf8')))
  const tag = process.env.EQ_E2E_SHOT_TAG ?? 'after'
  try {
    const app = await launchOnFixture(log, { userData })
    APP = app.app
    try {
      const page = await mainWindow(app.app)
      if (check('the Best in slot tab mounts its 23 cells', await openTab(page))) {
        await page.locator(card('ANY1')).scrollIntoViewIfNeeded()
        await shoot(page, `${tag}-any-cards`)
        await stepWornPerSlot(page, tag)
        const picks = await stepOneShield(page)
        await stepSwap(page, picks)
        await stepKeepWorn(page)
      }
      if (failures.length) await dumpArtifacts(page, 'bis-any-slots-FAIL')
    } finally {
      await app.close()
    }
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
