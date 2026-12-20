// A step of tests/e2e/quests.e2e.mts, run from stepMultiYield while The Fiery Avenger is open (owner,
// 2026-12-03, on the "Kill Miragul" node: "it's not obvious that you need to turn something in to get him to
// fight you"): on the committed data the kill's panel opens on "Spawn first: give Miragul's Phylactery to Lich
// of Miragul (spawns Miragul)", and the hand-in to the Lich says "Spawns: Miragul". WIRING ONLY: the rule is
// tests/questsSpawn.test.mts.

import type { Page } from 'playwright-core'
import { check } from './appHarness.mjs'
import { NODE, nodeSel, shoot } from './questsSteps.mjs'

const KILL = "i:miragul's robe"
const PANEL = '[data-testid="quest-node-panel"]'

/** The open panel's text at `testid`, '' when it never shows. */
async function panelText(page: Page, key: string, testid: string): Promise<string> {
  return page
    .waitForSelector(`${PANEL}[data-key="${key}"] [data-testid="${testid}"]`, { timeout: 10_000 })
    .then((el) => el.textContent())
    .then((t) => t ?? '')
    .catch(() => '')
}

export async function stepSpawn(page: Page): Promise<void> {
  await page.click(nodeSel(KILL))
  const status = await panelText(page, KILL, 'quest-focus-status')
  check("the Miragul kill's panel says what spawns him first", status.includes('Spawn first:') && status.includes('Lich of Miragul (spawns Miragul)'), status)
  await shoot(page, 'quest-spawn-first', PANEL)
  await page.keyboard.press('Escape')
  const lich = await page.evaluate((s) => [...document.querySelectorAll(s)].find((n) => (n.getAttribute('data-tip') ?? '').includes('Lich of Miragul'))?.getAttribute('data-key') ?? '', NODE)
  check('the hand-in to the Lich of Miragul is drawn', lich !== '', lich)
  if (lich === '') return
  await page.click(nodeSel(lich))
  const spawns = await panelText(page, lich, 'quest-focus-spawns')
  check("the Lich hand-in's panel says whom it spawns", spawns.startsWith('Spawns: Miragul'), spawns)
  await page.keyboard.press('Escape')
}
