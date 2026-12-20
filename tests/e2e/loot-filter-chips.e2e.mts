/**
 * THE LOOT TAB'S FILTER CHIPS (owner, 2026-12-16: "why is show tradeskills a hidden filter down below the real
 * filters? should be up with the filters", "it should filter everything, why would it filter only notable pickups?"),
 * in a hidden window. The rule is unit-tested (tests/lootTradeskill.test.mts); what only a window proves, over drops
 * this spec writes to the log itself:
 *
 *   1. nothing is hidden on a fresh install: the ingredients are in the table and in Notable pickups, the chip is off;
 *   2. the chip takes them off BOTH, says how many, the caption counts the same rows, and Show lists them again;
 *   3. it holds on the flat ledger too, is remembered across a tab switch, and Clear filters puts it back;
 *   4. a choice made on the old "show tradeskill" switch carries over.
 *
 * Run: `npm run test:e2e -- loot-filter-chips`. EQ_E2E_SHOTS=<dir> keeps pictures.
 */
import { appendFileSync } from 'node:fs'
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stamp } from './logFixture.mjs'
import { chipOn, chipText } from './chips.mjs'

const id = (s: string): string => `[data-testid="${s}"]`
const CHIP = id('loot-hide-tradeskill')
const HIDDEN = id('loot-tradeskill-hidden')
// Gnome Meat and Spider Silk are ingredients no quest takes; a Rusty Short Sword is in a recipe too, but it is a weapon.
const LINES = ['Gnome Meat', 'Spider Silk', 'Rusty Short Sword', 'Crushbone Belt'].map((item) => `--You have looted a ${item} from a gnome corpse.--`)

const listed = (page: Page): Promise<string[]> => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent?.trim() ?? ''), id('loot-item-name'))
const strip = (page: Page): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', id('loot-notable'))
const summary = (page: Page): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', id('loot-summary'))
const has = (rows: string[], item: string): boolean => rows.some((r) => r.includes(item))
const ingredients = (rows: string[]): boolean => has(rows, 'Gnome Meat') || has(rows, 'Spider Silk')

async function stepDefault(page: Page): Promise<void> {
  const rows = await settle(() => listed(page), (r) => has(r, 'Gnome Meat') && has(r, 'Rusty Short Sword'), { timeoutMs: 20_000 })
  check('on a fresh install the chip is off and the ingredients are in the table', (await chipOn(page, CHIP)) === false && has(rows, 'Gnome Meat') && has(rows, 'Spider Silk'), rows.slice(0, 8).join(' | '))
  const notable = await settle(() => strip(page), (t) => t.includes('Gnome Meat'), { timeoutMs: 20_000 })
  check('…and in Notable pickups, after what a quest takes', notable.includes('Gnome Meat') && notable.indexOf('Crushbone Belt') < notable.indexOf('Gnome Meat'), notable)
  check('nothing says hidden', (await countOf(page, HIDDEN)) === 0)
}

async function stepHide(page: Page): Promise<void> {
  const all = (await listed(page)).length
  await page.click(CHIP)
  const rows = await settle(() => listed(page), (r) => !ingredients(r), { timeoutMs: 20_000 })
  check('Hide tradeskill items takes them off the table and keeps the weapon', !ingredients(rows) && has(rows, 'Rusty Short Sword'), rows.slice(0, 8).join(' | '))
  const notable = await settle(() => strip(page), (t) => !t.includes('Gnome Meat'), { timeoutMs: 10_000 })
  check('…and off Notable pickups', !notable.includes('Gnome Meat') && notable.includes('Crushbone Belt'), notable)
  const note = await chipText(page, HIDDEN)
  const n = Number(/^(\d+) hidden: tradeskill items/.exec(note)?.[1] ?? -1)
  check('the list says how many, and the table is short by that many', n >= 2 && all - rows.length === n, `${note} / ${String(all)} -> ${String(rows.length)}`)
  const text = await summary(page)
  const m = /^([\d,]+) of ([\d,]+) loot events/.exec(text)
  check('the caption counts the rows listed, of all', m !== null && Number(m[1].replace(/,/g, '')) < Number(m[2].replace(/,/g, '')), text)
  await page.click(id('loot-group-each'))
  const flat = await settle(() => listed(page), (r) => r.length > 0 && !ingredients(r), { timeoutMs: 10_000 })
  check('the flat ledger leaves them out too', flat.length > 0 && !ingredients(flat))
  await page.click(id('loot-group-item'))
  await page.click(id('nav-timers'))
  await page.waitForSelector(CHIP, { state: 'detached', timeout: 15_000 })
  await page.click(id('nav-loot'))
  check('it is remembered across a tab switch', (await settle(() => chipOn(page, CHIP), (v) => v === true, { timeoutMs: 15_000 })) === true)
}

async function stepBack(page: Page): Promise<void> {
  await page.click(`${id('loot-tradeskill-hidden-show')}`)
  check('Show lists them again', ingredients(await settle(() => listed(page), ingredients, { timeoutMs: 10_000 })) && (await chipOn(page, CHIP)) === false)
  await page.click(CHIP)
  await page.click(id('loot-clear-filters'))
  check('Clear filters puts the chip back', (await settle(() => chipOn(page, CHIP), (v) => v === false, { timeoutMs: 10_000 })) === false)
  // the old switch stored '0' when somebody turned it off again: it hid the ingredients then, and the chip says so now
  await page.evaluate(() => localStorage.setItem('eq.loot.showTradeskill', '0'))
  await page.reload()
  await page.waitForSelector(id('nav-loot'), { timeout: 60_000 })
  await page.click(id('nav-loot'))
  check("a stored choice of the old switch carries over, said by the chip and the count", (await settle(() => chipOn(page, CHIP), (v) => v === true, { timeoutMs: 20_000 })) === true && (await settle(() => chipText(page, HIDDEN), (t) => t !== '', { timeoutMs: 20_000 })) !== '')
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, log, close } = await launchOnFixture('e2e-deep-link.log')
  try {
    const page = await mainWindow(app)
    appendFileSync(log.logPath, `${LINES.map((l) => `${stamp(new Date())} ${l}`).join('\n')}\n`)
    await page.waitForSelector(id('nav-loot'), { timeout: 60_000 })
    await page.click(id('nav-loot'))
    await stepDefault(page)
    await stepHide(page)
    await stepBack(page)
    if (failures.length) await dumpArtifacts(page, 'loot-filter-chips-FAIL')
  } finally {
    await close()
  }
  reportRun()
}

void main()
