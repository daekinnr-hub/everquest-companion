// respawnTierSteps — THE ZONE VIEW HOLDS EVERY TIER OF THE ZONE (owner, 2026-12-14: "don't restrict
// by difficulty, show all +0 through +4").
//
// Its own module for the reason the round 7-9 steps are: the spec that uses it
// (`respawn-timers.e2e.mts`) is past the repo's 400-code-line factoring ceiling, and this step needs
// no second renderer.
//
// WHAT ONLY THE REAL APP CAN SHOW. The filter, the chip's tier and the heading are pinned in
// tests/respawnTabTiers.test.mts; what they cannot claim is that a clock started in one tier is still
// on the zone side of the switch after a zone line on the live tail moves the character into another
// tier of the same zone, wearing its own tier chip, and that the switch and the title name the zone
// without the tier.
//
// WAIT FOR THE CONDITION, NEVER FOR THE CLOCK (wave E3): every read goes through `settle`.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import type { FixtureLog } from './logFixture.mjs'

/** A Ruins of Sebilis mob; nothing else in the spec kills it. */
const MOB = 'a sebilite protector'
const ZONE = 'The Ruins of Sebilis'

interface TierRow {
  mob: string
  tier: string
  text: string
}

function tierRows(page: Page): Promise<TierRow[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="respawn-row"]')].map((e) => ({
      mob: e.getAttribute('data-respawn-mob') ?? '',
      tier: e.querySelector('[data-testid="respawn-tier"]')?.getAttribute('data-tier') ?? '',
      text: (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()
    }))
  )
}

const textOf = (page: Page, testid: string): Promise<string> =>
  page.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '', testid)

const tiersOf = (rows: TierRow[]): string[] => rows.filter((r) => r.mob === MOB).map((r) => r.tier).sort()

export async function stepEveryTierOfTheZone(page: Page, log: FixtureLog): Promise<void> {
  await page.click('[data-testid="nav-timers"]', { timeout: 30_000 })
  await page.click('[data-testid="respawn-scope-zone"]', { timeout: 15_000 })
  log.append(`You have entered ${ZONE} 1 (Awakened).`, `You have slain ${MOB}!`)
  const watch = `[data-testid="respawn-candidate"][data-respawn-mob="${MOB}"] [data-testid="respawn-watch"]`
  await page.click(watch, { timeout: 30_000 })
  await page.mouse.move(0, 0)
  const started = await settle(() => tierRows(page), (r) => tiersOf(r).length === 1, { timeoutMs: 30_000 })
  if (!check('a clock is started in the +1 tier', tiersOf(started).length === 1, JSON.stringify(started))) return

  // INTO ANOTHER TIER OF THE SAME ZONE: the +1 clock stays on the zone side, chip and all.
  log.append(`You have entered ${ZONE} 2 (Adaptive).`)
  const title = await settle(() => textOf(page, 'timers-zone-title'), (t) => t === `${ZONE} · all tiers`, { timeoutMs: 30_000 })
  check('the title names the zone without its tier, and says all tiers', title === `${ZONE} · all tiers`, title)
  const moved = await tierRows(page)
  check('the +1 clock shows while standing in the +2, wearing its D1 chip', tiersOf(moved).join() === 'D1', JSON.stringify(moved))

  // A KILL IN THIS TIER: its own clock beside the other tier's, each with its own chip.
  log.append(`You have slain ${MOB}!`)
  const both = await settle(() => tierRows(page), (r) => tiersOf(r).length === 2, { timeoutMs: 30_000 })
  check('a kill in the +2 adds its own clock, the two told apart by their chips', tiersOf(both).join() === 'D1,D2', JSON.stringify(both))
  const tab = await textOf(page, 'respawn-scope-zone')
  check('the zone switch names the zone without its tier and counts every tier', tab === `${ZONE} (2)`, tab)
}
