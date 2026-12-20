/**
 * MANA AS TWO CHIPS (owner, 2026-12-16: "let's split Mana (with INT/WIS) into two options: Mana(with INT) and Mana(with
 * WIS)"): the steps bis-sheet.e2e.mts runs, kept here so the spec stays under the size ceiling. The scoring and the old
 * boards are unit-tested (tests/bisManaChips.test.mts); what a window proves: the pinned WAR/MNK/SHM starts with WIS
 * placed and INT in Unassigned, whose hover says it gives these classes no mana; each chip moves on its own; the totals
 * keep one Mana row; a line of board text from before the split puts both in one lane with the same picks and total. The
 * board is left as it was found.
 *
 * ONLY THE HIGHER OF INT AND WIS GIVES MANA (owner, 2026-12-16: "if you have 300 int and 200 wis, it uses the int and the wis
 * does nothing"; tests/manaHighest.test.mts has the search): `stepManaHighest` picks classes that cast from both and
 * reads the board's line, the totals row, the cards and the losing chip's menu, then that the sheet turns to the
 * other attribute when only its Mana stat is in a tier. The classes and the board are put back.
 */
import type { Page } from 'playwright-core'
import { check, countOf, settle } from './appHarness.mjs'

const chip = (attribute: 'INT' | 'WIS'): string => `[data-testid="bis-chip-MANA_${attribute}"]`
const TEXT = '[data-testid="bis-board-text"]'
const ROW = '[data-testid="bis-totals-stat-MANA"]'

const laneIs = (page: Page, attribute: 'INT' | 'WIS', lane: string): Promise<boolean> =>
  settle(async () => (await countOf(page, `[data-testid="bis-lane-${lane}"] ${chip(attribute)}`)) === 1, (ok) => ok, { timeoutMs: 10_000 })

async function move(page: Page, attribute: 'INT' | 'WIS', lane: string): Promise<boolean> {
  await page.click(chip(attribute), { timeout: 15_000 })
  await page.click(`[data-testid="bis-menu-${lane}"]`, { timeout: 15_000 })
  return laneIs(page, attribute, lane)
}

async function load(page: Page, line: string): Promise<void> {
  await page.fill(TEXT, line)
  await page.click('[data-testid="bis-load"]', { timeout: 15_000 })
}

/** The total on the summary line and every card's item. */
const sheet = (page: Page): Promise<string> =>
  page.evaluate(() => [document.querySelector('[data-testid="bis-summary"]')?.textContent ?? '', ...[...document.querySelectorAll('[data-testid="bis-cell"]')].map((c) => `${c.getAttribute('data-cell') ?? ''} ${c.querySelector('[data-testid="bis-cell-item"]')?.textContent ?? ''}`)].join(' | '))

const rowLabel = (page: Page, want: string): Promise<string> => settle(async () => (await page.textContent(ROW)) ?? '', (t) => t === want, { timeoutMs: 15_000 })

const NOTE = '[data-testid="bis-mana-note"]'
const LINE = /^Your (INT|WIS) is higher \((\d+) to (\d+)\), so (INT|WIS) gives no mana\.$/

/** The board's line once it reads so. */
const noteText = (page: Page, ok: (m: RegExpExecArray) => boolean = () => true): Promise<string> =>
  settle(async () => ((await countOf(page, NOTE)) === 1 ? ((await page.textContent(NOTE)) ?? '') : ''), (t) => {
    const m = LINE.exec(t)
    return m !== null && ok(m)
  }, { timeoutMs: 30_000 })

/** Opens the tab with other classes picked; the stored classes and board as they were, for putting back. */
async function withClasses(page: Page, classes: readonly string[], open: (page: Page) => Promise<boolean>): Promise<[string, string | null][]> {
  const was = await page.evaluate((c) => {
    const held = ['eq.gear.classes', 'eq.gear.tiers'].map((k): [string, string | null] => [k, localStorage.getItem(k)])
    localStorage.setItem('eq.gear.classes', JSON.stringify({ '*': c }))
    return held
  }, classes)
  await page.reload()
  await open(page)
  return was
}

export async function stepManaHighest(page: Page, shoot: (page: Page, name: string) => Promise<void>, open: (page: Page) => Promise<boolean>): Promise<void> {
  check('classes that cast from one attribute get no line about it', (await countOf(page, NOTE)) === 0)
  const was = await withClasses(page, ['SHM', 'WIZ', 'MNK'], open)
  // The board is the trio's, WIS alone in a tier; the preset puts both Mana stats in S for these classes.
  await page.click('[data-testid="bis-reset"]', { timeout: 15_000 })
  check('classes that cast from both start with both Mana stats placed', (await laneIs(page, 'INT', 'S')) && (await laneIs(page, 'WIS', 'S')))
  const line = await noteText(page)
  const m = LINE.exec(line)
  const [wins, high, low, loses] = [m?.[1] ?? '', Number(m?.[2]), Number(m?.[3]), m?.[4] ?? '']
  check('the board says which of INT and WIS gives the mana, and why', m !== null && wins !== loses && high > low, line)
  const row = (await page.textContent(ROW)) ?? ''
  check('the totals row names the one that counts, with the same line', row === `Mana (with ${wins})${line}`, row)
  await page.locator(ROW).scrollIntoViewIfNeeded()
  await shoot(page, '0-mana-highest-totals')
  const cards = await sheet(page)
  const reasons = await page.evaluate(() => document.querySelector('[data-testid="bis-view"]')?.textContent ?? '')
  check('no card credits the other with mana', !new RegExp(`Mana \\+\\d+ \\([^)]*${loses} `).test(reasons) && reasons.includes(`(${wins} `), cards.slice(0, 160))
  await page.click(chip(loses as 'INT' | 'WIS'), { timeout: 15_000 })
  const menu = await settle(async () => ((await countOf(page, '[data-testid="bis-chip-menu"]')) === 1 ? ((await page.textContent('[data-testid="bis-chip-menu"]')) ?? '') : ''), (t) => t !== '', { timeoutMs: 10_000 })
  check("the losing stat's menu says it gives no mana", menu.includes(`Your ${wins} is higher, so ${loses} gives no mana.`), menu.slice(0, 200))
  await shoot(page, '0-mana-highest')
  await page.keyboard.press('Escape')
  await settle(async () => countOf(page, '[data-testid="bis-chip-menu"]'), (n) => n === 0, { timeoutMs: 10_000 })

  // Only the other stat in a tier: the sheet builds for it, and it becomes the higher one.
  await move(page, wins as 'INT' | 'WIS', 'Off')
  await move(page, loses as 'INT' | 'WIS', 'S')
  const turned = await noteText(page, (x) => x[1] === loses)
  check('with only the other stat in a tier the sheet builds for it', LINE.exec(turned)?.[1] === loses, turned)
  await shoot(page, '0-mana-highest-one')
  await page.evaluate((held) => {
    for (const [k, v] of held) {
      if (v === null) localStorage.removeItem(k)
      else localStorage.setItem(k, v)
    }
  }, was)
  await page.reload()
  check('back on the trio', await open(page))
  check('…with no line again', (await countOf(page, NOTE)) === 0)
}

export async function stepManaChips(page: Page, shoot: (page: Page, name: string) => Promise<void>): Promise<void> {
  check('a shaman trio starts with Mana (with WIS) placed', await laneIs(page, 'WIS', 'S'), (await page.textContent(chip('WIS'))) ?? '')
  check('…and Mana (with INT) in Unassigned', await laneIs(page, 'INT', 'Off'), (await page.textContent(chip('INT'))) ?? '')
  const title = (await page.getAttribute(chip('INT'), 'title')) ?? ''
  check('…whose hover says INT gives these classes no mana', title.includes('no mana from INT'), title)
  const before = await sheet(page)
  const one = await rowLabel(page, 'Mana (with WIS)')
  check('the totals name the one placed', one === 'Mana (with WIS)', one)

  check('INT moves to B on its own', (await move(page, 'INT', 'B')) && (await laneIs(page, 'WIS', 'S')))
  const both = await rowLabel(page, 'Mana (with INT/WIS)')
  const why = (await page.getAttribute(ROW, 'title')) ?? ''
  check('the totals keep one Mana row, its hover saying the lanes', both === 'Mana (with INT/WIS)' && why.includes('plain Mana counts once, in S') && (await countOf(page, ROW)) === 1, `${both}: ${why}`)
  await page.click(chip('INT'), { timeout: 15_000 })
  await settle(async () => countOf(page, '[data-testid="bis-chip-menu"]'), (n) => n === 1, { timeoutMs: 10_000 })
  await shoot(page, '0-mana-chips')
  await page.keyboard.press('Escape')
  await settle(async () => countOf(page, '[data-testid="bis-chip-menu"]'), (n) => n === 0, { timeoutMs: 10_000 })
  await move(page, 'INT', 'Off')

  await page.click('[data-testid="bis-copy"]', { timeout: 15_000 })
  const line = await settle(() => page.inputValue(TEXT), (t) => t.startsWith('bis2:'), { timeoutMs: 10_000 })
  // Two letters on the end say the two lanes (INT, WIS); without them it is the line from before the split.
  await load(page, line.replace(/xS(?=;|$)/, ''))
  const joined = (await laneIs(page, 'INT', 'S')) && (await laneIs(page, 'WIS', 'S'))
  check('a line from before the split puts both chips in its Mana lane', joined, line)
  const stats = / · \d+ stats count/
  const after = await settle(() => sheet(page), (t) => t.replace(stats, '') === before.replace(stats, ''), { timeoutMs: 20_000 })
  check('…with the same total and the same picks', after.replace(stats, '') === before.replace(stats, ''), `${before.slice(0, 90)} -> ${after.slice(0, 90)}`)
  await load(page, line)
  check("the new line puts each back in its own lane", (await laneIs(page, 'INT', 'Off')) && (await laneIs(page, 'WIS', 'S')))
}
