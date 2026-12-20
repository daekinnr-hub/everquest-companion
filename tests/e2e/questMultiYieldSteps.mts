// A step of tests/e2e/quests.e2e.mts, run from stepGateName while The Fiery Avenger is open (owner,
// 2026-12-03: "why is head and robe split, is that because i need to do it twice?"; since 2026-12-06 that drawing is
// the "One step per source" switch, and the default is a node per item, questYieldSplitSteps.mts): with the switch on,
// on the committed data the one kill of Miragul is the node for Miragul's Robe AND Miragul's Head, no "Dropped / Miragul's Head"
// node is drawn, the kill's hover counts each item, the final's focus block (Turn in) lists the Robe and the
// Head separately, and the kill's focus block loots both with their own counts. The switch is put back off. WIRING ONLY: the rule is tests/questsMultiYield.test.mts.
// The spawn check follows (questSpawnSteps.mts).

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { NODE, nodeSel } from './questsSteps.mjs'
import { stepSpawn } from './questSpawnSteps.mjs'

const KILL = "i:miragul's robe"
const FINAL = 'r:The Fiery Avenger'

const CHIP = '[data-testid="quest-combine-yields"]'

/** The "One step per source" switch to `on`, waiting for the Head's own node to go (on) or come (off). */
async function combine(page: Page, on: boolean): Promise<void> {
  if ((await page.getAttribute(CHIP, 'aria-pressed').catch(() => null)) !== String(on)) await page.click(CHIP)
  await settle(() => page.evaluate((s) => document.querySelector(s) !== null, nodeSel("i:miragul's head")), (h) => h !== on, { timeoutMs: 15_000 })
}

export async function stepMultiYield(page: Page): Promise<void> {
  await page.waitForSelector(nodeSel(FINAL), { timeout: 15_000 }).catch(() => undefined)
  await combine(page, true)
  const keys = await page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.getAttribute('data-key') ?? ''), NODE)
  check("The Fiery Avenger draws the Miragul kill and no separate Miragul's Head node", keys.includes(KILL) && !keys.includes("i:miragul's head"), keys.join(' | '))
  const title = (await page.getAttribute(nodeSel(KILL), 'data-tip')) ?? ''
  check("the kill's hover counts each item it drops", title.includes("Gives: Miragul's Robe") && title.includes("Miragul's Head 0 / 1"), title)
  await page.click(nodeSel(FINAL))
  const items = await page
    .waitForSelector(`[data-testid="quest-node-panel"][data-key="${FINAL}"] [data-testid="quest-focus-input"]`, { timeout: 10_000 })
    .then(() => page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-node-panel"] [data-testid="quest-focus-input"]')].map((n) => n.textContent ?? '')))
    .catch(() => [] as string[])
  check("the final's Turn in lists Miragul's Robe and Miragul's Head separately", items.some((t) => t.includes("Miragul's Robe")) && items.some((t) => t.includes("Miragul's Head")), items.join(' | '))
  await page.keyboard.press('Escape')
  await page.click(nodeSel(KILL))
  const tallies = await page
    .waitForSelector(`[data-testid="quest-node-panel"][data-key="${KILL}"] [data-testid="quest-focus-out-tally"]`, { timeout: 10_000 })
    .then(() => page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-node-panel"] [data-testid="quest-focus-out"]')].map((n) => n.textContent ?? '')))
    .catch(() => [] as string[])
  check("the kill's focus block loots both items, each with its own have / need", tallies.some((t) => t.includes("Miragul's Robe0 of 1") && t.includes("Miragul's Head0 of 1")), tallies.join(' | '))
  await page.keyboard.press('Escape')
  await combine(page, false)
  await stepSpawn(page)
}
