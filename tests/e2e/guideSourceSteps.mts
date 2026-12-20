/**
 * THE RUN IS MY LOG'S ONLY (owner, 2026-12-06: "remove current trio from developers that makes no
 * sense"). On Leveling > Guide, the "Current trio & journey" controls show under My log and are gone
 * under Developer's route; going back to My log brings them back with the chip as it was. Next
 * door to leveling.e2e.mts, which is at the repo's line budget.
 */
import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { expectNoBrokenWords } from './layoutGuards.mjs'
import { chipOn } from './chips.mjs'

const GUIDE_TAB = '[data-testid="leveling-tab-guide"]'
const STATS_TAB = '[data-testid="leveling-tab-stats"]'
const SOURCE_LOG = '[data-testid="guide-source-log"]'
const SOURCE_DEV = '[data-testid="guide-source-dev"]'
const JOURNEY = '[data-testid="guide-journey"]'
const RUN_ONLY = '[data-testid="guide-journey-only"]'

const journeyShown = (page: Page): Promise<number> => page.locator(JOURNEY).count()

export async function stepGuideSource(page: Page): Promise<void> {
  await page.click(GUIDE_TAB, { timeout: 15_000 })
  const mounted = await page.waitForSelector(SOURCE_DEV, { timeout: 15_000 }).then(() => true, () => false)
  if (!check('Leveling > Guide mounts with its source switch', mounted)) return
  await page.click(SOURCE_LOG)
  check('under My log the "Current trio & journey" controls show', (await settle(() => journeyShown(page), (n) => n > 0, { timeoutMs: 5_000 })) > 0)
  const wasOn = await chipOn(page, RUN_ONLY)
  await page.click(SOURCE_DEV)
  check("under Developer's route the run's controls are gone", (await settle(() => journeyShown(page), (n) => n === 0, { timeoutMs: 5_000 })) === 0)
  // The route's zone names wrap at spaces, never mid-word (owner, 2026-12-12: "NEVER happens again!").
  const route = await page.waitForSelector('[data-testid="guide-route"]', { timeout: 10_000 }).then(() => true, () => false)
  if (check("Developer's route draws the route", route)) await expectNoBrokenWords(page, '[data-testid="app-content"]', "Leveling guide, Developer's route")
  await page.click(SOURCE_LOG)
  const back = await settle(() => journeyShown(page), (n) => n > 0, { timeoutMs: 5_000 })
  check('back under My log they return', back > 0)
  if (back > 0) check('…with the chip as it was', wasOn !== null && (await chipOn(page, RUN_ONLY)) === wasOn)
  // leave the tab on Stats, where the rest of the spec expects it
  await page.click(STATS_TAB)
}
