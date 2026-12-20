// A step of tests/e2e/quests.e2e.mts (owner, 2026-12-06, on the Magician Epic's "Kill A Magician" node titled with all
// four Torn Pages of Mastery: "show it split, and have a toggle where someone can combine items from single
// npc/source"): on the committed data The Fiery Avenger's Miragul kill draws a node per item (Robe, Head); the
// "One step per source" chip beside Hide complete draws them as one node and back; the choice outlives a relaunch
// (`stepYieldSplitKept`). The Magician Epic's Torn Page of Mastery Earth panel lists at most five droppers, the page's
// own first, then "N more sources" (owner: "we don't want to see 500 ways to get an item"). WIRING ONLY: which steps
// split, the ticks across the switch and the source order are tests/questsYieldSplit.test.mts.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { nodeSel, openQuest, shoot } from './questsSteps.mjs'

const FIERY = 'The Fiery Avenger'
const MAGE = 'Magician Epic Quest'
const ROBE = "i:miragul's robe"
const HEAD = "i:miragul's head"
const EARTH = 'i:torn page of mastery earth'
const FIRE = 'i:torn page of mastery fire'
const CHIP = '[data-testid="quest-combine-yields"]'
const EPICS = '[data-testid="quests-chip-epic"]'

const has = (page: Page, sel: string): Promise<boolean> => page.evaluate((s) => document.querySelector(s) !== null, sel)
const pressed = (page: Page): Promise<string | null> => page.getAttribute(CHIP, 'aria-pressed').catch(() => null)
const textOf = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)

/** Click the chip and wait for `sel` to come (true) or go (false); true when it did. */
async function flip(page: Page, sel: string, present: boolean): Promise<boolean> {
  await page.click(CHIP)
  return (await settle(() => has(page, sel), (h) => h === present, { timeoutMs: 15_000 })) === present
}

/** The list's Epic quests chip on or off (epics wait on Kunark: on lists the Magician Epic). */
async function setEpics(page: Page, on: boolean): Promise<void> {
  if (await has(page, '[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.waitForSelector(EPICS, { timeout: 15_000 }).catch(() => undefined)
  if ((await page.getAttribute(EPICS, 'aria-pressed').catch(() => null)) !== String(on)) await page.click(EPICS).catch(() => undefined)
}

async function openEpic(page: Page, name: string): Promise<boolean> {
  await setEpics(page, true)
  return openQuest(page, name)
}

async function magicianShots(page: Page): Promise<void> {
  if (!check('Magician Epic Quest opens', await openEpic(page, MAGE))) return
  const four = await settle(() => has(page, nodeSel(FIRE)), (h) => h, { timeoutMs: 15_000 })
  check('Magician Epic: the kill draws a node per Torn Page', four && (await has(page, nodeSel(EARTH))))
  await page.mouse.move(0, 0)
  await shoot(page, 'yield-split-magician', '[data-testid="quest-steps"]')
  await page.click(nodeSel(EARTH))
  await page.waitForSelector('[data-testid="quest-node-sources"]', { timeout: 10_000 }).catch(() => undefined)
  const rows = await page.evaluate(() => document.querySelectorAll('[data-testid="quest-node-source"]').length)
  const more = await textOf(page, '[data-testid="quest-node-sources-more"]')
  const first = await textOf(page, '[data-testid="quest-node-source"]')
  check('the panel lists at most five droppers, the page\'s NPC first, then "N more sources"', rows > 0 && rows <= 5 && first.startsWith('A Magician') && /^\d+ more sources$/.test(more), `${String(rows)} rows, "${first}", "${more}"`)
  await shoot(page, 'yield-split-sources-panel', '[data-testid="quests-view"]')
  await page.keyboard.press('Escape')
  if (await flip(page, nodeSel(FIRE), false)) await shoot(page, 'yield-combined-magician', '[data-testid="quest-steps"]')
  await flip(page, nodeSel(FIRE), true)
  await setEpics(page, false)
}

export async function stepYieldSplit(page: Page): Promise<void> {
  if (!check('The Fiery Avenger opens', await openQuest(page, FIERY))) return
  const split = await settle(() => has(page, nodeSel(HEAD)), (h) => h, { timeoutMs: 15_000 })
  check('split by default: the Miragul kill draws the Robe and the Head as nodes of their own', split && (await has(page, nodeSel(ROBE))))
  check('the "One step per source" chip sits in the steps bar, off', (await has(page, `[data-testid="quest-steps-bar"] ${CHIP}`)) && (await pressed(page)) === 'false')
  const gone = await flip(page, nodeSel(HEAD), false)
  const robe = await textOf(page, nodeSel(ROBE))
  check('on: one node for the kill, titled with both items', gone && robe.includes("Miragul's Robe") && robe.includes("Miragul's Head") && (await pressed(page)) === 'true', robe)
  const back = await flip(page, nodeSel(HEAD), true)
  check('off again: the Head is its own node', back && (await pressed(page)) === 'false')
  await magicianShots(page)
  // left on for the relaunch (stepYieldSplitKept)
  const left = (await openQuest(page, FIERY)) && (await settle(() => has(page, nodeSel(HEAD)), (h) => h, { timeoutMs: 15_000 })) && (await flip(page, nodeSel(HEAD), false))
  check('the switch is left on for the relaunch', left)
}

/** After a relaunch: the switch is as it was left (on), and turning it off brings the split back. */
export async function stepYieldSplitKept(page: Page): Promise<void> {
  if (!(await openQuest(page, FIERY))) return
  await page.waitForSelector(nodeSel(ROBE), { timeout: 15_000 }).catch(() => undefined)
  check('"One step per source" outlives a relaunch', (await pressed(page)) === 'true' && !(await has(page, nodeSel(HEAD))), String(await pressed(page)))
  await flip(page, nodeSel(HEAD), true)
}
