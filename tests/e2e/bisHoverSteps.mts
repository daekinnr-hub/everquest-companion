/**
 * THE SLOT HOVER, LIGHTER (owner, 2026-12-14, on the CHEST hover: "i don't see what the skill mod is doing, too much
 * going on here"): the steps bis-sheet.e2e.mts runs, kept here so the spec stays under the size ceiling. What is proven
 * is the wiring: a runner-up's skill mod line (`Block 3% ≈ +1 AC (est.)`; `Offense 5% ≈ +11 Attack`, measured since
 * 2026-12-16, with no `est.`) reaches its hover as a table row, marked an estimate where it is one, with the same stand-in amount in its Diff; the slider line waits behind Details. The amounts, and that
 * they are the score's own, are unit-tested (tests/bisSkillMods.test.mts).
 */
import type { Page } from 'playwright-core'
import { check, countOf, note, settle } from './appHarness.mjs'

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

const card = (c: string): string => `[data-testid="bis-cell"][data-cell="${c}"]`
const COMPARE = '[data-testid="bis-compare"]'

/** The cards a combat skill mod sits on in the committed data (Chardoki Golem Frame, Pawbusting Gloves, a Dodge belt). */
const MOD_CELLS = ['CHEST', 'HANDS', 'WAIST'] as const

/** Opens `cell`'s Next best list and answers the index of the first row with a skill mod line, -1 for none. */
async function rowWithMod(page: Page, cell: string): Promise<number> {
  const c = page.locator(card(cell))
  await c.scrollIntoViewIfNeeded()
  await c.click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, `${card(cell)} [data-testid="bis-next-row"]`)) > 0, 10_000)
  return page.evaluate((q) => [...document.querySelectorAll(q)].findIndex((r) => r.querySelector('[data-testid="bis-skill-mod-estimate"]') !== null), `${card(cell)} [data-testid="bis-next-row"]`)
}

/** The ≈ amount a line or a Diff states: `≈ +1 AC`. */
const amountOf = (text: string): string => /≈ [+−-]?[\d.]+ [A-Za-z]+/.exec(text)?.[0] ?? ''

/** The first of MOD_CELLS whose Next best list has a row with a skill mod line, left open; index -1 when none has. */
async function findModRow(page: Page): Promise<{ cell: string; index: number }> {
  for (const c of MOD_CELLS) {
    const index = await rowWithMod(page, c)
    if (index >= 0) return { cell: c, index }
    await page.locator(card(c)).click({ position: { x: 12, y: 8 } })
  }
  return { cell: '', index: -1 }
}

const SKILL_MOD_CHIP = '[data-testid="bis-chip-SKILL_MOD"]'

/** Moves the Skill mods chip to `tier` through its menu, as a player does. */
async function skillModsTo(page: Page, tier: 'S' | 'C'): Promise<boolean> {
  await page.locator(SKILL_MOD_CHIP).scrollIntoViewIfNeeded()
  await page.click(SKILL_MOD_CHIP, { timeout: 15_000 })
  await until(async () => (await countOf(page, '[data-testid="bis-chip-menu"]')) === 1, 10_000)
  await page.click(`[data-testid="bis-menu-${tier}"]`, { timeout: 15_000 })
  return until(async () => (await countOf(page, `[data-testid="bis-lane-${tier}"] ${SKILL_MOD_CHIP}`)) === 1, 10_000)
}

/** A runner-up's skill mod line and its hover's estimate row say the same amount. */
export async function stepSkillModHover(page: Page, shoot: (page: Page, name: string) => Promise<void>): Promise<void> {
  let { cell, index } = await findModRow(page)
  // ON THE DEFAULT BOARD THE FIXTURE MAY RANK NO SKILL-MOD ITEM INTO A NEXT BEST LIST: since Best in
  // slot counts only the buffs the character can cast now (owner, 2026-12-14, bis-usable-buffs), the
  // three items fall out of the five runners-up here. What is proven is the wiring, so the step then
  // weights Skill mods as a player who cares about them would (S), and puts the chip back after.
  let raised = false
  if (index < 0) {
    raised = check('no Next best row carries a skill mod on the default board, so Skill mods goes to S', await skillModsTo(page, 'S'))
    if (raised) ({ cell, index } = await findModRow(page))
  }
  try {
    if (check('a Next best row says what its skill mod counts as', index >= 0, cell || MOD_CELLS.join(' '))) await hoverModRow(page, cell, index, shoot)
  } finally {
    if (raised) check('…and Skill mods goes back to C', await skillModsTo(page, 'C'))
    else note('a Next best row carried a skill mod on the default board; the Skill mods chip was not moved')
  }
}

async function hoverModRow(page: Page, cell: string, index: number, shoot: (page: Page, name: string) => Promise<void>): Promise<void> {
  const row = page.locator(`${card(cell)} [data-testid="bis-next-row"]`).nth(index)
  const line = ((await row.locator('[data-testid="bis-skill-mod-estimate"]').textContent()) ?? '').trim()
  const measured = line.startsWith('Offense')
  check(`…in its stand-in's points, ${measured ? 'the measured Offense no estimate' : 'marked an estimate'}`, amountOf(line) !== '' && line.endsWith('(est.)') === !measured, line)
  // On the name, as a player points at an item; a row is one line since 2026-12-16, and its centre can fall on a mark
  // whose own hover keeps the compare shut. The card's own compare (its pick's mods) can still be on screen while the
  // row's opens, so the step waits for the row's: every open compare's skill mod Diffs are read.
  await row.locator('[data-testid="bis-next-name-text"]').hover()
  const fits = (d: string): boolean => amountOf(d) === amountOf(line) || d === '='
  const diffs = await settle(
    () => page.evaluate((q) => Array.from(document.querySelectorAll(q)).map((el) => el.textContent ?? ''), `${COMPARE} tr[data-chip="SKILL_MOD"]${measured ? ':not([data-estimate])' : '[data-estimate="true"]'} [data-testid="bis-diff"]`),
    (all) => all.some(fits),
    { timeoutMs: 10_000 }
  )
  check(`its hover has the mod as a row whose Diff is the line's amount (${cell})`, diffs.some(fits), `${line} / ${diffs.join(' | ')}`)
  const said = await page.evaluate((q) => [...document.querySelectorAll(q)].map((el) => el.textContent ?? '').join(' | '), COMPARE)
  check('the slider line and Includes STA wait behind Details', !said.includes('(the slider)') && !said.includes('Includes STA') && said.endsWith('Details'), said.slice(-160))
  await shoot(page, '5b-skill-mod-hover')
  await page.mouse.move(5, 5)
  await page.locator(card(cell)).click({ position: { x: 12, y: 8 } })
  await until(async () => (await countOf(page, '[data-testid="bis-next-row"]')) === 0, 10_000)
}

/** Hovers `cell` and opens the hover's Details; answers the hover's text. */
export async function hoverDetails(page: Page, cell: string): Promise<string> {
  await page.locator(card(cell)).hover()
  await page.waitForSelector(`${COMPARE} [data-testid="bis-compare-details"]`, { timeout: 10_000 }).catch(() => null)
  await page.click(`${COMPARE} [data-testid="bis-compare-details"]`, { timeout: 10_000 }).catch(() => null)
  return settle(
    () => page.evaluate((q) => document.querySelector(q)?.textContent ?? '', COMPARE),
    (t) => t.includes('(the slider)'),
    { timeoutMs: 10_000 }
  )
}
