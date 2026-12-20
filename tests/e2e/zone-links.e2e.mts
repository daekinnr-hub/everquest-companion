/**
 * Headless Electron integration test for THE ZONE LINKS (owner, 2026-12-04: "We need all links that previously
 * went to the MAPS root tab to go to the ZONE tab instead for that zone. I clicked on Northern Karana from a
 * faction item in the factions tab and it took me to the world map.").
 *
 * WIRING ONLY (WORKFLOW.md, "What belongs in e2e"): the nav row opens Maps on the World view; a quest's zone on
 * an opened Factions row opens Maps on the Zone view with that zone, with a "Back to Factions" that returns to
 * the tab; the Achievements tab's map button does the same with a "Back to Achievements"; no renderer console
 * error on the way. Which calls may write the zone pick and park the view, and that every router door onto Maps
 * goes through the one arrival, is unit-tested and scanned (tests/zoneLinkOpener.test.mts).
 *
 * The Factions tab reads the committed faction dump (Karana Residents is touched, so the default view lists it;
 * its quests start in the Karana plains). The Achievements tab reads the committed slayer dump.
 *
 * Run: `npm run test:e2e -- zone-links`.
 */
import { copyFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { zoneShortName, zoneShortNameFromCatalog } from '../../src/shared/zones'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'

const FACTION = 'Karana Residents'
const SEARCH = 'input[data-testid="factions-search"]'
const sel = (id: string): string => `[data-testid="${id}"]`
const count = (page: Page, s: string): Promise<number> => page.evaluate((x) => document.querySelectorAll(x).length, s)
const text = (page: Page, s: string): Promise<string> => page.evaluate((x) => document.querySelector(x)?.textContent?.trim() ?? '', s)

/** The committed faction dump, staged as the fixture character's. */
function stageFactionDump(log: FixtureLog): void {
  const at = join(log.installDir, 'Primitive_freeport-WAR-Factions.txt')
  copyFileSync(join(import.meta.dirname, '..', 'fixtures', 'Drywrought_oggok-WAR-Factions.txt'), at)
  const now = new Date()
  utimesSync(at, now, now)
}

/** Where the Maps tab stands: which view is selected, the zone chip, and the Back's words. */
const mapsState = (page: Page): Promise<{ zoneTab: boolean; worldTab: boolean; world: number; chip: string; back: string }> =>
  page.evaluate(() => ({
    zoneTab: document.querySelector('[data-testid="maps-tab-map"]')?.getAttribute('aria-selected') === 'true',
    worldTab: document.querySelector('[data-testid="maps-tab-world"]')?.getAttribute('aria-selected') === 'true',
    world: document.querySelectorAll('[data-testid="world-map"]').length,
    chip: document.querySelector('[data-testid="maps-zone-chip"]')?.textContent?.trim() ?? '',
    back: document.querySelector('[data-testid="maps-back"]')?.textContent?.trim() ?? ''
  }))

async function stepNavRow(page: Page): Promise<void> {
  await page.click(sel('nav-maps'), { timeout: 30_000 })
  const at = await settle(() => mapsState(page), (s) => s.worldTab, { timeoutMs: 30_000 })
  check('the nav row opens Maps on the World view, with no Back', at.worldTab && at.back === '', JSON.stringify(at))
}

/** Arrived from a zone link: the Zone view, on `zone`, with a Back naming `from`. Then the Back. */
async function landedOnZone(page: Page, zone: string, from: string, home: string): Promise<void> {
  const at = await settle(() => mapsState(page), (s) => s.zoneTab && s.chip === zone, { timeoutMs: 30_000 })
  check(`a zone link from ${from} opens Maps on the Zone view`, at.zoneTab && !at.worldTab && at.world === 0, JSON.stringify(at))
  check(`…on that zone (${zone})`, at.chip === zone, at.chip)
  check(`…with a Back to ${from}`, at.back.toLowerCase() === `back to ${from.toLowerCase()}`, at.back)
  if (at.back === '') return
  await page.click(sel('maps-back'))
  const back = await page.waitForSelector(home, { timeout: 20_000 }).then(
    () => true,
    () => false
  )
  check(`Back returns to ${from}`, back)
}

/** The opened row's first quest zone that is a link, and the stem it names. */
async function stepFactions(page: Page): Promise<void> {
  await page.click(sel('nav-factions'), { timeout: 30_000 })
  await page.waitForSelector(SEARCH, { timeout: 60_000 })
  await page.fill(SEARCH, FACTION)
  const id = await settle(
    () =>
      page.evaluate((n) => {
        for (const r of document.querySelectorAll('[data-testid^="factions-row-"]')) {
          if ((r.querySelector('td span')?.textContent?.trim().toLowerCase() ?? '') === n) return r.getAttribute('data-testid')
        }
        return null
      }, FACTION.toLowerCase()),
    (x) => x !== null,
    { timeoutMs: 30_000 }
  )
  if (!check(`${FACTION} is on the Factions table`, id !== null)) return
  await page.click(sel(id ?? ''))
  // the quests are under All (the switch opens on Best ways since 2026-12-07)
  await page.click(sel('factions-raise-all'), { timeout: 30_000 })
  const links = await settle(() => count(page, sel('factions-zone-link')), (n) => n > 0, { timeoutMs: 30_000 })
  if (!check(`${FACTION}'s quests name a zone as a link`, links > 0)) return
  const name = await text(page, sel('factions-zone-link'))
  const stem = zoneShortName(name) ?? zoneShortNameFromCatalog(name) ?? ''
  await page.click(`${sel('factions-zone-link')} >> nth=0`)
  await landedOnZone(page, stem, 'Factions', SEARCH)
}

/** The Slayer plan's zone list (the family picked in the rail, then "Pick nearly done"): its first map button. */
async function stepAchievements(page: Page): Promise<void> {
  await page.click(sel('nav-slayer'), { timeout: 30_000 })
  await page.waitForSelector(sel('achievements-rail'), { timeout: 60_000 })
  const family = await page.evaluate(() => {
    const row = [...document.querySelectorAll<HTMLElement>('[data-testid="achievements-rail-row"]')].find((r) => r.textContent?.trim().startsWith('Slayer') === true)
    row?.click()
    return row !== undefined
  })
  if (!check('the rail lists the Slayer family', family)) return
  await page.click(sel('slayer-pick-nearly'), { timeout: 20_000 })
  const button = sel('slayer-zone-map')
  const n = await settle(() => count(page, button), (x) => x > 0, { timeoutMs: 30_000 })
  if (!check('the Slayer plan lists a zone with a map button', n > 0)) return
  const label = (await page.getAttribute(`${button} >> nth=0`, 'aria-label')) ?? ''
  const name = label.replace(/^Open the map of /, '')
  const stem = zoneShortName(name) ?? zoneShortNameFromCatalog(name) ?? ''
  await page.click(`${button} >> nth=0`)
  const at = await settle(() => mapsState(page), (s) => s.zoneTab && s.chip !== '', { timeoutMs: 30_000 })
  check('a zone link from Achievements opens Maps on the Zone view', at.zoneTab && !at.worldTab && at.world === 0, JSON.stringify(at))
  check(`…on that zone (${name})`, stem === '' ? at.chip !== '' : at.chip === stem, `${stem} -> ${at.chip}`)
  check('…with a Back to Achievements', at.back.toLowerCase() === 'back to achievements', at.back)
  if (at.back === '') return
  await page.click(sel('maps-back'))
  const back = await page.waitForSelector(sel('achievements-view'), { timeout: 20_000 }).then(
    () => true,
    () => false
  )
  check('Back returns to Achievements', back)
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log', { achievements: 'slayer-open-Achievements.txt' })
  stageFactionDump(log)
  const userData = makeUserData()
  try {
    const { app, close } = await launchOnFixture(log, { userData })
    let page: Page | null = null
    try {
      page = await mainWindow(app)
      const errors: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      page.on('pageerror', (e) => errors.push(String(e)))
      await page.waitForSelector(sel('nav-overview'), { timeout: 60_000 })
      await stepNavRow(page)
      await stepFactions(page)
      await stepNavRow(page)
      await stepAchievements(page)
      check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
      if (failures.length) await dumpArtifacts(page, 'zone-links-FAIL')
    } finally {
      await close()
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
