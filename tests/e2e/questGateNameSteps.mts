// A step of tests/e2e/quests.e2e.mts (owner, 2026-12-03, The Fiery Avenger: a dashed "Faction / Standing:
// Warmly" node beside "Faction / Deepwater Knights: Warmly", "uh, what faction?"): on the committed data
// the quest draws ONE Deepwater Knights gate, no unnamed one, and the gate's hover and panel say the page
// named the faction. WIRING ONLY: the rule is tests/questGateFaction.test.mts. The same open quest then
// carries the one-kill-two-items check (questMultiYieldSteps.mts).

import type { Page } from 'playwright-core'
import { check } from './appHarness.mjs'
import { stepMultiYield } from './questMultiYieldSteps.mjs'
import { NODE, nodeSel, openQuest, shoot } from './questsSteps.mjs'

const FIERY = 'The Fiery Avenger'
const DWK = 'g:Deepwater Knights:Warmly'

export async function stepGateName(page: Page): Promise<void> {
  if (!check('The Fiery Avenger opens', await openQuest(page, FIERY))) return
  await page.waitForSelector(nodeSel(DWK), { timeout: 15_000 }).catch(() => undefined)
  const gates = await page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.getAttribute('data-key') ?? ''), `${NODE}[data-kind="gate"]`)
  check('The Fiery Avenger draws one Deepwater Knights gate and no gate naming no faction', gates.length === 1 && gates[0] === DWK, gates.join(' | '))
  const title = (await page.getAttribute(nodeSel(DWK), 'data-tip')) ?? ''
  check("the gate's hover says the page names the faction", title.includes('the page names Deepwater Knights for these turn-ins'), title)
  await shoot(page, 'fiery-gate-named', '[data-testid="quest-steps"]')
  await page.click(nodeSel(DWK))
  const from = await page
    .waitForSelector('[data-testid="quest-gate-from"]', { timeout: 10_000 })
    .then((el) => el.textContent())
    .catch(() => null)
  check("the gate's panel says where the name came from", (from ?? '').includes('the page names Deepwater Knights'), String(from))
  await page.keyboard.press('Escape')
  await stepMultiYield(page)
}
