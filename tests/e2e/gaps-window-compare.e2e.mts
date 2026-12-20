/**
 * Headless Electron spec for A CAPTURED WINDOW OF A KNOWN ITEM AGAINST ITS WIKI PAGE (owner, 2026-12-06, AH1:
 * "sure we can have that but it needs to be intuitive for the user, a normal copy should just copy, but they
 * need a <> compare").
 *
 * WIRING ONLY. Which fields differ, and how, is pinned in tests/itemWindowDiff.test.mts on the same picture.
 * This proves what only the real app can: his Unjeweled Dragon Head Hilt window, dropped in the picture inbox
 * (read app-wide as a paste), is compared with the item's page instead of being ignored; it becomes ONE Items
 * row tagged Update page that says what differs; its "<> Compare" opens the two side by side.
 *
 * The Copy buttons are not clicked: they write the machine's real clipboard, which the owner may be using
 * while the suite runs. The text is the row's ordinary Copy, unit-tested with the page builder.
 *
 * Run: `npm run test:e2e -- gaps-window-compare` (or node --import tsx this file).
 */
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle, waitHydrated } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

const SHOTS = join(import.meta.dirname, '..', 'fixtures', 'shots')
const ITEM = 'Unjeweled Dragon Head Hilt'
const textOf = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => el.textContent ?? '').catch(() => '')

async function dropInInbox(page: Page, app: Awaited<ReturnType<typeof launchOnFixture>>['app']): Promise<void> {
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  const inbox = join(userData, 'picture-inbox')
  mkdirSync(inbox, { recursive: true })
  copyFileSync(join(SHOTS, 'unjeweled-dragon-head-hilt.png'), join(inbox, 'unjeweled-dragon-head-hilt.png'))
  await page.click('[data-testid="nav-gaps"]', { timeout: 15_000 })
  await page.click('[data-testid="gaps-domain"] button[value="item"]', { timeout: 15_000 })
  await page.fill('[data-testid="gaps-search"]', ITEM)
}

/** The wiki's flags as the details pane names them ('' when it names none), or null when there is no row. */
async function stepRow(page: Page): Promise<string | null> {
  const rows = await settle(() => countOf(page, '[data-testid="gaps-row"]'), (n) => n === 1, { timeoutMs: 90_000 })
  if (!check('the window of a known item makes one Items row', rows === 1, `${String(rows)} rows`)) return null
  check('…tagged Update page, since the wiki has the page', (await countOf(page, '[data-testid="gaps-row"] [data-testid="gaps-job-update"]')) === 1)
  await page.click('[data-testid="gaps-row"]')
  const pane = await settle(() => textOf(page, '[data-testid="gaps-details-pane"]'), (t) => t.includes('No Trade, Quest'), { timeoutMs: 15_000 })
  // The wiki side moves with the page (2026-12-18: "Lore Equipped, Magic Item, No Trade"), so it is not pinned:
  // the intent kept is that the details name the flags field, the wiki's flags and the game's, and that they differ.
  const wikiFlags = /flags: wiki (.+?) · game No Trade, Quest/.exec(pane)?.[1] ?? ''
  check('…whose details say what differs', wikiFlags !== '' && wikiFlags !== 'No Trade, Quest', pane.slice(0, 400))
  check('…and asks nothing of where it comes from: the page has that already', !pane.includes('where it comes from'))
  check('…and whose Copy is the ordinary Copy wiki page', (await textOf(page, '[data-testid="gaps-details-pane"] [data-testid="gaps-copy-page"]')).includes('Copy wiki page'))
  return wikiFlags
}

async function stepCompare(page: Page, wikiFlags: string): Promise<void> {
  await page.click('[data-testid="gaps-details-pane"] [data-testid="gaps-window-compare"]')
  await page.waitForSelector('[data-testid="window-compare"]', { timeout: 10_000 })
  const diffs = await textOf(page, '[data-testid="window-compare-diffs"]')
  check('<> Compare lists the field, what the wiki says and what the game shows', diffs.includes('Wiki says') && diffs.includes('Your game shows') && wikiFlags !== '' && diffs.includes(wikiFlags) && diffs.includes('No Trade, Quest'), diffs)
  const wiki = await textOf(page, '[data-testid="window-compare-wiki"]')
  const game = await textOf(page, '[data-testid="window-compare-game"]')
  check('…and both stat blocks whole, side by side', wiki.includes('MAGIC ITEM') && game.includes('No Trade, Quest') && game.includes('Size: SMALL'), `${wiki} | ${game}`)
  check('…with the updated page one click away', (await textOf(page, '[data-testid="window-compare-copy"]')).includes('Copy the updated page'))
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-toast.log')
  const userData = makeUserData()
  try {
    const launched = await launchOnFixture(log, { userData })
    const page = await mainWindow(launched.app)
    try {
      await waitHydrated(page)
      await dropInInbox(page, launched.app)
      const wikiFlags = await stepRow(page)
      if (wikiFlags !== null) await stepCompare(page, wikiFlags)
      if (failures.length > 0) await dumpArtifacts(page, 'gaps-window-compare')
    } finally {
      await launched.close()
    }
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    await log.dispose()
    await removeUserData(userData)
  }
  reportRun()
}

void main()
