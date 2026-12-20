/**
 * THE SPELLBOOK'S "I HAVE" / "I DON'T HAVE" CHIPS (PR #31, alathon, 2026-12-12) AND ITS COLUMNS PICKER (owner,
 * 2026-12-17), in a hidden window at 1100 px. The filter and the column choice are unit-tested
 * (tests/spellbookOwnership.test.mts, tests/spellbookColumns.test.mts); what only a window proves:
 *
 *   1. with no `/outputfile spellbook` both chips are greyed, every spell is listed, and one line beside the chips says
 *      what to type;
 *   2. an export written while the app runs fills the chips with NO click (owner, 2026-12-17: "or, ya know, just
 *      update?"; main follows the file, src/main/outputs/spellbookWatch.ts), and the line goes;
 *   3. the two chips split the list with nothing lost, one at a time, and off is every spell again;
 *   4. the default columns fit 1100 px with no sideways scroll, and the Columns picker adds one (drawn, sortable,
 *      stored) and its reset takes it back.
 *
 * Run: `npm run test:e2e -- spellbook-ownership`. EQ_E2E_SHOTS=<dir> keeps pictures.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, note, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, writeSpellbookDump } from './logFixture.mjs'

const id = (s: string): string => `[data-testid="${s}"]`
const COUNT = id('spellbook-count')
const HAVE = id('spellbook-owned')
const LACK = id('spellbook-missing')
const HINT = id('spellbook-ownership-hint')
const DEFAULT_HEADS = ['Spell', 'Classes', 'Kind', 'Line', 'Grants']
const WIDTH = 1100

/** The first number of "N of M spells" (or of "M spells"). */
async function shown(page: Page): Promise<number> {
  const text = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? '', COUNT)
  return Number(/\d+/.exec(text)?.[0] ?? NaN)
}
const greyed = (page: Page, sel: string): Promise<boolean> => page.evaluate((s) => document.querySelector(s)?.getAttribute('aria-disabled') === 'true', sel)
const until = (fn: () => Promise<boolean>): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: 20_000 })
const heads = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...document.querySelectorAll('[data-testid="spellbook-table"] thead th')].map((th) => th.textContent?.trim() ?? ''))
/** How far the table's own box scrolls sideways, and every drawn column's width. */
const sideways = (page: Page): Promise<{ over: number; pane: number; cols: Record<string, number> }> =>
  page.evaluate(() => {
    const table = document.querySelector('[data-testid="spellbook-table"]')
    const box = table?.parentElement
    const cols: Record<string, number> = {}
    for (const c of table?.querySelectorAll('col') ?? []) cols[c.getAttribute('data-col') ?? '?'] = Math.round(c.getBoundingClientRect().width)
    return { over: box ? box.scrollWidth - box.clientWidth : -1, pane: box?.clientWidth ?? 0, cols }
  })

async function shoot(app: ElectronApplication, page: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  const win = await app.browserWindow(page)
  const b64 = await win.evaluate(async (w) => {
    w.webContents.invalidate()
    await new Promise((r) => setTimeout(r, 400))
    const b = w.getContentBounds()
    return (await w.webContents.capturePage({ x: 0, y: 0, width: b.width, height: b.height }, { stayHidden: true })).toPNG().toString('base64')
  })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
}

async function ownership(app: ElectronApplication, page: Page, installDir: string): Promise<void> {
  check('the Spellbook lists the catalogue', await until(async () => (await shown(page)) > 0))
  const all = await shown(page)
  check('with no export both chips are greyed', (await greyed(page, HAVE)) && (await greyed(page, LACK)))
  const hint = await page.evaluate((s) => document.querySelector(s)?.textContent ?? null, HINT)
  check('with no export one line says what to type', hint === 'Type /outputfile spellbook in game to use these', String(hint))
  await shoot(app, page, 'spellbook-hint-no-export')

  writeSpellbookDump(installDir, 'Drywrought_oggok-WAR-Spellbook.txt')
  const woke = await until(async () => !(await greyed(page, HAVE)) && !(await greyed(page, LACK)))
  check('an export written while the app runs wakes the chips with no click', woke)
  check('and the line beside them goes', (await countOf(page, HINT)) === 0)
  await shoot(app, page, 'spellbook-chips-enabled')

  await page.click(HAVE)
  check('I have narrows the list', await until(async () => (await shown(page)) < all))
  const have = await shown(page)
  await page.click(LACK)
  check("I don't have is the rest of it, nothing lost", await until(async () => (await shown(page)) === all - have), `${String(have)} + ${String(await shown(page))} of ${String(all)}`)
  check('the book has spells and lacks some', have > 100 && have < all, String(have))
  await page.click(LACK)
  check('off is every spell again', await until(async () => (await shown(page)) === all))
  check('the export line is drawn once', (await countOf(page, id('spellbook-dump-line'))) === 1)
}

async function columns(app: ElectronApplication, page: Page): Promise<void> {
  check('the default columns are drawn', JSON.stringify(await heads(page)) === JSON.stringify(DEFAULT_HEADS), (await heads(page)).join(', '))
  const fits = await sideways(page)
  check(`the default columns need no sideways scroll at ${String(WIDTH)} px`, fits.over <= 1, JSON.stringify(fits))
  await shoot(app, page, 'spellbook-default-columns-1100')

  await page.click(id('spellbook-columns-toggle'))
  await page.waitForSelector(id('spellbook-columns-option-mana'), { timeout: 10_000 })
  await shoot(app, page, 'spellbook-columns-picker')
  await page.click(id('spellbook-columns-option-mana'))
  check('a picked column is drawn', await until(async () => (await heads(page)).includes('Mana')))
  const stored = await page.evaluate(() => localStorage.getItem('eq.spells.columns'))
  check('the pick is stored', stored === JSON.stringify(['level', 'kind', 'line', 'grants', 'mana']), String(stored))
  // Every column at once, for the record of what each one needs (the reason the default is what it is).
  for (const c of ['figure', 'cast', 'duration', 'upgrade', 'source']) await page.click(id(`spellbook-columns-option-${c}`))
  note(`every column at ${String(WIDTH)} px: ${JSON.stringify(await sideways(page))}`)
  await page.keyboard.press('Escape')
  await page.click(id('spellbook-sort-mana'))
  check('a picked column sorts', await until(() => page.evaluate((s) => document.querySelector(s)?.getAttribute('aria-sort') !== null, id('spellbook-sort-mana'))))
  await page.click(id('spellbook-columns-toggle'))
  await page.click(id('spellbook-columns-reset'))
  await page.keyboard.press('Escape')
  check('reset is the default again', await until(async () => JSON.stringify(await heads(page)) === JSON.stringify(DEFAULT_HEADS)))
  check('and nothing is stored', (await page.evaluate(() => localStorage.getItem('eq.spells.columns'))) === null)
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, log, close } = await launchOnFixture('e2e-planner.log')
  try {
    const page = await mainWindow(app)
    await (await app.browserWindow(page)).evaluate((w, width) => w.setContentSize(width, 760), WIDTH)
    await page.waitForSelector(id('nav-spells'), { timeout: 60_000 })
    await page.click(id('nav-spells'))
    await ownership(app, page, log.installDir)
    await columns(app, page)
    if (failures.length) await dumpArtifacts(page, 'spellbook-ownership-FAIL')
  } finally {
    await close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
