// Steps of tests/e2e/quest-overlay.e2e.mts for a step that can be done in several zones (owner, 2026-12-16, in
// Blackburrow with Monk Headband Quests in the plan and This zone on: "why is the headband quest not showing in my
// overlay for quests"): the gnoll pup's zone on the wiki is "Various", and its page is filed under four real zones.
// What the zones are is unit-tested in tests/questsSeveralZones.test.mts; here the rows, the groups and the tab's panel.

import type { Page } from 'playwright-core'
import { check, countOf, settle } from './appHarness.mjs'
import type { FixtureLog } from './logFixture.mjs'
import type { Shoot } from './questOverlayTreeSteps.mjs'

const QUEST = 'Monk Headband Quests'
const PUP = '[data-testid="quest-overlay-row"][data-key="i:gnoll pup scalp"]'
const ROW_PLAN = `[data-testid="quests-row"][data-page="${QUEST}"] [data-testid="quests-row-plan"]`

const textOf = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => el.textContent ?? '').catch(() => '')

/** The zone group the pup's row is under, by its header. */
const groupOfPup = (overlay: Page): Promise<string> =>
  overlay.evaluate((sel) => document.querySelector(sel)?.closest('[data-testid="quest-overlay-group"]')?.querySelector('[data-testid="quest-overlay-zone"]')?.textContent ?? '', PUP)

async function inOverlay(overlay: Page, log: FixtureLog, shoot: Shoot): Promise<void> {
  log.append('You have entered Blackburrow.')
  await overlay.click('[data-testid="quest-overlay-here"]')
  const here = await settle(() => textOf(overlay, `${PUP} [data-testid="quest-overlay-place"]`), (t) => t.startsWith('Blackburrow'), { timeoutMs: 20_000 })
  check('This zone in Blackburrow keeps "Loot Gnoll Pup Scalp", which names its zones and not "Various"', /^Blackburrow, .+ and 2 more$/.test(here), here)
  await shoot(overlay, 'several-zones-next')
  await overlay.click('[data-testid="quest-overlay-sort-zone"]')
  const group = await settle(() => groupOfPup(overlay), (t) => t.startsWith('Blackburrow'), { timeoutMs: 10_000 })
  check('…and Closest zone has it under "Blackburrow · here"', group === 'Blackburrow · here', group)
  await shoot(overlay, 'several-zones-closest')
  log.append('You have entered Everfrost Peaks.')
  const moved = await settle(() => groupOfPup(overlay), (t) => t.startsWith('Everfrost'), { timeoutMs: 20_000 })
  check('zoning to another of its zones moves the row there', moved === 'Everfrost Peaks · here', moved)
  log.append('You have entered Najena.')
  const gone = await settle(() => countOf(overlay, PUP), (n) => n === 0, { timeoutMs: 20_000 })
  check('in a zone that is none of them it is left out', gone === 0)
  await overlay.click('[data-testid="quest-overlay-here"]')
  await overlay.click('[data-testid="quest-overlay-sort-next"]')
}

/** The step's panel on the quest page: every zone, each a link. */
async function inTab(page: Page, shoot: Shoot): Promise<void> {
  const open = `[data-testid="quests-row"][data-page="${QUEST}"]`
  await page.evaluate((s) => (document.querySelector(s)?.querySelector('button.MuiButtonBase-root:not([data-testid])') as HTMLElement | null)?.click(), open)
  await page.waitForSelector('[data-testid="quests-page"]', { timeout: 15_000 })
  await page.click('[data-testid="quest-mode-list"]')
  await page.click('[data-testid="quest-list-row"][data-key="i:gnoll pup scalp"]')
  const zones = await settle(() => textOf(page, '[data-testid="quest-node-details"] [data-testid="quest-zone-names"]'), (t) => t !== '', { timeoutMs: 10_000 })
  check('the step panel lists the four zones', ['Blackburrow', 'Everfrost Peaks', 'North Qeynos', 'Qeynos Hills'].every((z) => zones.includes(z)) && !zones.includes('Various'), zones)
  await shoot(page, 'several-zones-panel')
  await page.click('[data-testid="quests-to-list"]')
}

/** Add the headband quest to the plan, look for its pup step, and take it off again. */
export async function stepSeveralZones(page: Page, overlay: Page, log: FixtureLog, shoot: Shoot): Promise<void> {
  await page.click('[data-testid="nav-quests"]')
  if (await page.$('[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.fill('input[data-testid="quests-search"]', QUEST)
  await page.waitForSelector(ROW_PLAN, { timeout: 15_000 })
  await page.click(ROW_PLAN)
  const there = await settle(() => countOf(overlay, PUP), (n) => n > 0, { timeoutMs: 20_000 })
  if (check('the headband quest\'s pup step reaches the overlay', there > 0)) await inOverlay(overlay, log, shoot)
  await inTab(page, shoot)
  await page.click(ROW_PLAN)
}
