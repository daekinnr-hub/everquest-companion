/**
 * Headless Electron integration test for THE ZONE PAGE'S MOB CARD AND LOOT HERE (owner, 2026-12-14: "can we do like
 * hover cards or click cards on the mob names ... and a suggested loot here based on the mobs"; requirements/
 * map-improvements.md).
 *
 * WIRING ONLY (BRANCH_NOTES, Test hygiene: what e2e checks): the ranking, the marks and the worn compare are pinned by
 * tests/lootHere.test.mts. Here:
 *   1. a mob name in the sidebar shows the app's mob card on hover, with its drops;
 *   2. a click pins the card: its drop names are the app's item anchors; Escape closes it;
 *   3. the sidebar's Loot here view lists upgrades for the fixture character, each with its gain, and the mob list
 *      marks a mob that drops one.
 *
 * THE CHARACTER: the e2e-maps log (The Southern Desert of Ro, map packs junctioned from this machine's install) with an
 * `/outputfile inventory` dump that wears a helmet and nothing else, so every scoring drop that fits a bare slot is an
 * upgrade on the Best in slot board whatever the corpus holds. A machine with no map packs or no named mob with a
 * drop says so and skips, as maps.e2e.mts does.
 *
 * Run: `npm run test:e2e -- zone-page`.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, note, reportRun, settle } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

const NAV_MAPS = '[data-testid="nav-maps"]'
const HEADER = '[data-testid="maps-header"]'
const MOB_ROW = '[data-testid="maps-pane-mob"]'
const MOB_NAME = '[data-testid="maps-pane-mob-name"]'
const HOVER_CARD = '[data-testid="mob-hover-card"]'
const CARD_DROP = '[data-testid="mob-card-drop"]'
const PINNED = '[data-testid="maps-mob-card-pinned"]'
const LOOT_VIEW = '[data-testid="maps-pane-view-loot"]'
const MOBS_VIEW = '[data-testid="maps-pane-view-mobs"]'
const UPGRADES = '[data-testid="maps-loot-upgrades"]'

/** A helmet and nothing else: every bare slot an item fits is a place it beats what is worn. */
const THIN_DUMP = [
  'Location\tName\tID\tCount\tSlots',
  'Head\tValorium Helmet +1\t4851\t1\t10',
  ...['Ear', 'Face', 'Ear', 'Neck', 'Shoulders', 'Arms', 'Back', 'Wrist', 'Wrist', 'Range', 'Hands', 'Primary', 'Secondary', 'Fingers', 'Fingers', 'Chest', 'Legs', 'Feet', 'Waist', 'Ammo'].map((loc) => `${loc}\tEmpty\t0\t0\t0`)
].join('\n')

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

/** The Zone view of the log's zone, with the sidebar's mob rows. False (said why) when there are none to test. */
async function openZone(page: Page): Promise<boolean> {
  await page.waitForSelector(NAV_MAPS, { timeout: 60_000 })
  // The Best in slot board for a warrior trio (bis-sheet.e2e.mts's pick), so drops score for a class the log may not state.
  await page.evaluate(() => {
    localStorage.setItem('eq.gear.classes', JSON.stringify({ '*': ['WAR', 'MNK', 'SHM'] }))
    localStorage.removeItem('eq.maps.paneView')
  })
  await page.reload()
  await page.waitForSelector(NAV_MAPS, { timeout: 60_000 })
  await page.click(NAV_MAPS, { timeout: 15_000 })
  await page.waitForSelector('[data-testid="world-map"]', { timeout: 30_000 }).catch(() => undefined)
  await page.click('[data-testid="maps-tab-map"]', { timeout: 15_000 }).catch(() => undefined)
  const mounted = await page.waitForSelector(HEADER, { timeout: 30_000 }).then(() => true, () => false)
  if (!check('the Zone view mounts', mounted)) return false
  const rows = await until(async () => (await countOf(page, MOB_ROW)) > 0, 30_000)
  if (!rows) note('no named mob rows for the log zone on this machine (no map packs?): the card and Loot here steps are skipped')
  return rows
}

/** 1. Hover mob names until one card lists drops; returns that row's index, or -1. */
async function stepHover(page: Page): Promise<number> {
  const n = Math.min(await countOf(page, MOB_NAME), 12)
  for (let i = 0; i < n; i += 1) {
    await page.locator(MOB_NAME).nth(i).scrollIntoViewIfNeeded()
    await page.locator(MOB_NAME).nth(i).hover()
    const shown = await until(async () => (await countOf(page, HOVER_CARD)) > 0, 5000)
    if (!shown) continue
    const drops = await until(async () => (await countOf(page, `${HOVER_CARD} ${CARD_DROP}`)) > 0, 5000)
    if (drops) {
      check('hovering a mob name shows the mob card with its drops', true)
      return i
    }
    await page.mouse.move(0, 0)
  }
  check('hovering a mob name shows the mob card with its drops (first 12 rows)', false)
  return -1
}

/**
 * A REAL MOUSE CLICK at the name's middle. The name of a mob with no stated spawn point sits in a disabled
 * (`aria-disabled`) row and takes the pointer itself (`pointerEvents: auto`, the wished-drops caption's rule);
 * Playwright's own click would wait forever for the row to be enabled, and `force` would not prove the click lands.
 */
async function clickName(page: Page, i: number): Promise<void> {
  const name = page.locator(MOB_NAME).nth(i)
  await name.scrollIntoViewIfNeeded()
  const box = await name.boundingBox()
  if (box !== null) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** Whose card is pinned (the card's own `data-mob`), or null. */
function pinnedMob(page: Page): Promise<string | null> {
  return page.evaluate((sel) => document.querySelector(`${sel} [data-testid="mob-hover-card"]`)?.getAttribute('data-mob') ?? null, PINNED)
}

/** 2. A click pins the card: item anchors on its drops; another mob's click swaps it; Escape closes it. */
async function stepPin(page: Page, i: number): Promise<void> {
  // The NAME: a mob with no stated spawn point has a disabled row, and its name alone takes the click.
  await clickName(page, i)
  const pinned = await until(async () => (await countOf(page, PINNED)) === 1, 10_000)
  check('a click on the mob\'s name pins the card', pinned)
  check('…and the quick card steps aside', await until(async () => (await countOf(page, HOVER_CARD)) === 1, 5000), 'one card: the pinned one')
  const anchors = await countOf(page, `${PINNED} [data-testid="planner-donor-name"]`)
  check('the pinned card\'s drops are item anchors (the item card on hover)', anchors > 0, String(anchors))
  await page.locator(`${PINNED} [data-testid="planner-donor-name"]`).first().hover()
  check('…hovering one opens the item card', await until(async () => (await countOf(page, '[data-testid="item-card"]')) > 0, 10_000))
  const first = await pinnedMob(page)
  const other = i + 1 < (await countOf(page, MOB_NAME)) ? i + 1 : i - 1
  if (other >= 0) {
    await clickName(page, other)
    const swapped = await until(async () => (await countOf(page, PINNED)) === 1 && (await pinnedMob(page)) !== first, 10_000)
    check('another mob\'s click pins its card in place of the first', swapped, `${String(first)} -> ${String(await pinnedMob(page))}`)
  }
  await page.keyboard.press('Escape')
  check('Escape closes the pinned card', await until(async () => (await countOf(page, PINNED)) === 0, 5000))
}

/** 3. Loot here lists upgrades with their gain; the mob list marks a mob that drops one. */
async function stepLootHere(page: Page): Promise<void> {
  await page.click(LOOT_VIEW)
  const listed = await until(async () => (await countOf(page, `${UPGRADES} [data-testid="maps-loot-row"]`)) > 0, 60_000)
  check('Loot here lists upgrades for the fixture character', listed, String(await countOf(page, `${UPGRADES} [data-testid="maps-loot-row"]`)))
  const gains = await page.locator(`${UPGRADES} [data-testid="maps-loot-gain"]`).allTextContents()
  check('…each with its gain and slot', gains.length > 0 && gains.every((g) => /^▲ \+\d+\.\d \S/.test(g)), gains.slice(0, 3).join(' | '))
  await page.click(MOBS_VIEW)
  check('the mob list marks a mob that drops an upgrade', await until(async () => (await countOf(page, '[data-testid="maps-pane-upgrade"]')) > 0, 10_000))
}

async function run(page: Page): Promise<void> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  if (await openZone(page)) {
    const i = await stepHover(page)
    if (i >= 0) await stepPin(page, i)
    await stepLootHere(page)
  }
  check('no renderer page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  if (failures.length) await dumpArtifacts(page, 'zone-page-FAIL')
}

async function main(): Promise<void> {
  buildIfStale()
  const userData = makeUserData()
  const log = stageFixture('e2e-maps.log', { maps: true, inventory: 'Primitive_freeport-Inventory.txt' })
  writeFileSync(join(log.installDir, `Primitive_${log.serverOf('Primitive')}-Inventory.txt`), `${THIN_DUMP}\n`)
  try {
    const app = await launchOnFixture(log, { userData })
    try {
      await run(await mainWindow(app.app))
    } finally {
      await app.close()
    }
  } finally {
    await log.dispose()
    await removeUserData(userData)
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
