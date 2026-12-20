/**
 * Headless Electron spec for the place chips a NEW player sees (owner, 2026-12-16, asked "ship your list, so new players see
 * those labels from day one?": "sure"). The rules are tests/sightingsSeed.test.mts's; this one proves the shipped list
 * reaches the item card of a player who never looted the mob, that the hover says the loot was other players', and that the
 * player's own first loot of the mob replaces it.
 *
 * Run: `npm run test:e2e -- seed-places`. `EQ_E2E_SHOTS=<folder>` keeps a picture of each card.
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { CARD, cardOf, shootCard } from './itemCardSteps.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

const QUEST = 'Warrior Epic Quest'

/** The open card's place chips, `place: hover`. */
const chips = (page: Page): Promise<string[]> =>
  page.evaluate(
    (s) => [...document.querySelectorAll(`${s} [data-testid="item-card-drop-sources"] [data-testid="place-chip"]`)].map((e) => `${e.getAttribute('data-place') ?? ''}: ${e.getAttribute('title') ?? ''}`),
    CARD
  )

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  const userData = makeUserData()
  try {
    const run = await launchOnFixture(log, { userData })
    try {
      const page = await mainWindow(run.app)
      await page.waitForSelector('[data-testid="nav-quests"]', { timeout: 60_000 })
      await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
      await page.waitForSelector('[data-testid="quests-row"]', { timeout: 60_000 })

      await cardOf(page, QUEST, 'Ancient Blade')
      const raid = await chips(page)
      check('a raid drop the player never saw: Raid, and the hover says other players looted it', raid.length === 1 && raid[0].startsWith('raid: ') && raid[0].includes('other players looted it in a raid instance (from their logs, not yours)'), raid.join(' | '))
      await shootCard(run.app, page, 'seed-raid')

      await cardOf(page, QUEST, 'Spiroc Wingblade')
      const sky = await chips(page)
      check('a Plane of Sky drop: open world and Dungeon Crawl by other players', sky.some((c) => c.startsWith('open: ') && c.includes('other players')) && sky.some((c) => c.startsWith('crawl: ') && c.includes('other players')), sky.join(' | '))
      await shootCard(run.app, page, 'seed-sky')

      log.append('You have entered The Plane of Sky.')
      log.append("--You have looted a Spiroc Wingblade from The Spiroc Lord's corpse.--")
      const own = await settle(
        async () => {
          await cardOf(page, QUEST, 'Spiroc Wingblade')
          return chips(page)
        },
        (c) => c.some((x) => x.includes('you looted it in the open world')),
        { timeoutMs: 60_000 }
      )
      check("the player's own loot replaces the shipped list: no word of other players, no Dungeon Crawl", own.some((c) => c.includes('you looted it in the open world')) && !own.some((c) => c.includes('other players') || c.startsWith('crawl')), own.join(' | '))
      await shootCard(run.app, page, 'seed-own')
      if (failures.length) await dumpArtifacts(page, 'seed-places-FAIL')
    } finally {
      await run.close()
    }
  } finally {
    await log.dispose()
    await removeUserData(userData)
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
