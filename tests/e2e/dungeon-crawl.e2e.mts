/**
 * Headless Electron spec for the DUNGEON CRAWL KILL TRACKER (owner, 2026-12-04: "Build out a kill
 * tracker for DC (Dungeon Crawls) that shows how many kills out of how many required").
 *
 * WIRING ONLY. Which kills count and the count a crawl needs are pinned in the engine's
 * crawl_kills tests (a real run: 35 yours + 2 guards = 37) and tests/crawlKills.test.mts. This
 * proves what only the real app can: the engine's crawlKills module reaches the Dungeon Crawl
 * overlay and the Overview's zone strip, a crawl started live moves both, and the past-runs dialog
 * opens on the finished run.
 *
 * Run: `npm run test:e2e -- dungeon-crawl` (or node --import tsx this file).
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, overlayWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

interface Bridge {
  toggleOverlay: (k: string) => Promise<boolean>
}

const textOf = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => el.textContent ?? '').catch(() => '')

async function stepRuns(page: Page): Promise<void> {
  await page.click('[data-testid="nav-overview"]', { timeout: 15_000 })
  const button = await settle(() => countOf(page, '[data-testid="crawl-strip-runs"]'), (n) => n === 1, { timeoutMs: 60_000 })
  check('outside a crawl, the zone strip offers the finished runs', button === 1)
  if (button !== 1) return
  await page.click('[data-testid="crawl-strip-runs"]')
  const rows = await settle(() => countOf(page, '[data-testid="crawl-runs-row"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('the runs dialog lists the fixture run', rows === 1)
  const cells = await page.getByTestId('crawl-runs-row').getByRole('cell').allInnerTexts()
  check('the reward is one stack of four Major fragments in 7:14', cells.slice(4, 8).join('|') === '4 Major|4|7:14|7:14', cells.join(' / '))
  check('its columns sort', (await countOf(page, '[data-testid="crawl-runs-sort-kills"]')) === 1)
  await page.keyboard.press('Escape')
  await settle(() => countOf(page, '[data-testid="crawl-runs-table"]'), (n) => n === 0, { timeoutMs: 10_000 })
}

async function stepOverlay(page: Page, app: Parameters<typeof overlayWindow>[0]): Promise<Page | null> {
  await page.evaluate(() => (window as unknown as { eq: Bridge }).eq.toggleOverlay('crawl'))
  const overlay = await overlayWindow(app, 'crawl')
  check('the Overlay menu opens a ?kind=crawl window', overlay !== null)
  if (!overlay) return null
  const done = await settle(() => textOf(overlay, '[data-testid="crawl-overlay-count"]'), (t) => t.startsWith('37 / 37'), { timeoutMs: 30_000 })
  check('engine data reaches the overlay: the finished run reads 37 / 37', done.startsWith('37 / 37'), done)
  const reward = await textOf(overlay, '[data-testid="crawl-overlay-reward"]')
  check('the overlay credits the chest once', reward === '4 Major fragments from chest', reward)
  check('the completed run retains its zone time', (await textOf(overlay, '[data-testid="crawl-overlay-time"]')).includes('7:14 in zone'))
  return overlay
}

async function stepXp(page: Page, app: Parameters<typeof overlayWindow>[0]): Promise<void> {
  await page.evaluate(() => (window as unknown as { eq: Bridge }).eq.toggleOverlay('xp'))
  const xp = await overlayWindow(app, 'xp')
  check('the XP overlay opens', xp !== null)
  if (!xp) return
  // The fixture is back in the hub. Include the finished Refined instance in the XP window.
  await xp.evaluate(() => window.eqOverlay.setConfig({ xpSlice: 'all' }))
  const detail = xp.getByTestId('xp-row-fragment-fragment of major potential').getByTestId('xp-detail')
  check('XP shows total and latest fragment stack', await detail.innerText() === '4 gained (+4)')
  const last = await xp.getByTestId('xp-last-crawl').innerText()
  check('XP shows fragments beside the last run’s zone time', last.includes('4 Major fragments') && last.includes('7:14 in zone'), last)
}

async function stepLive(page: Page, overlay: Page | null, log: ReturnType<typeof stageFixture>): Promise<void> {
  const wrote = log.append(
    'Player Primitive creating instance New Sebilis Expedition 9999.',
    'You have entered New Sebilis Expedition 4 (Refined).',
    'You have slain a spiderling!',
    'A decaying skeleton has been slain by Trooper Axyl!',
    'You have slain a spiderling pet!'
  )
  check('the append driver wrote the new crawl', wrote === 5)
  if (overlay) {
    const live = await settle(() => textOf(overlay, '[data-testid="crawl-overlay-count"]'), (t) => t.startsWith('2 / 37'), { timeoutMs: 30_000 })
    check('a crawl started live moves the overlay', live.startsWith('2 / 37'), live)
    check('the next run starts without the old reward', (await countOf(overlay, '[data-testid="crawl-overlay-reward"]')) === 0)
  }
  const strip = await settle(() => textOf(page, '[data-testid="crawl-strip"]'), (t) => t.includes('2 / 37'), { timeoutMs: 30_000 })
  check('inside the crawl, the zone strip says the count', strip.startsWith('Dungeon Crawl: 2 / 37 kills'), strip)
  log.append('You have completed the Dungeon Crawl and earned reward loot!')
  if (overlay) {
    await overlay.getByTestId('crawl-overlay-reward').filter({ hasText: '0 fragments' }).waitFor()
    log.append('You looted 4 Fragment of Major Potential from Reward Chest and stored it in your currency')
    const reward = await settle(() => textOf(overlay, '[data-testid="crawl-overlay-reward"]'), (t) => t.includes('from chest'))
    check('a later chest updates the finished run live', reward === '4 Major fragments from chest', reward)
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('dc-sebilis-guard-kills.log')
  const { app, close } = await launchOnFixture(log)
  const page = await mainWindow(app)
  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  try {
    await stepRuns(page)
    await stepXp(page, app)
    const overlay = await stepOverlay(page, app)
    overlay?.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(`crawl overlay: ${m.text()}`)
    })
    await stepLive(page, overlay, log)
    check('no renderer console errors in either window', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'dungeon-crawl')
    await close()
    await log.dispose()
  }
  reportRun()
}

void main()
