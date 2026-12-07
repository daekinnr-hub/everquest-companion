/**
 * e2e: the wish star on the Tradeskills tab (owner, 2026-12-06: "maybe show favorites somewhere?",
 * then "or wishlists or something"). The star is the wish list's, so a starred item is listed under
 * "Working towards" at once, with what one takes, and it is still there after a relaunch.
 *
 *   - Working towards is drawn even with nothing wished, as one line saying how to fill it;
 *   - a Make an item search result carries the star; a click lights it;
 *   - Working towards lists the item, with its materials line, and its own row carries the lit star;
 *   - after a relaunch on the same user data the row is still there;
 *   - the row's star takes the wish off again, and the empty line comes back.
 *
 * Run: `npm run test:e2e -- tradeskill-wish-star`.
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle, settleGone } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

const sel = (id: string): string => `[data-testid="${id}"]`
const NAV_OVERVIEW = sel('nav-overview')
const HOME = sel('tradeskills-home')
const SEARCH = sel('tradeskill-plan-search')
const RESULT = sel('tradeskill-plan-result')
const NAME = sel('planner-donor-name')
const ROW = sel('tradeskills-wished-row')
const EMPTY = sel('tradeskills-wished-empty')
const ITEM = 'Golden Ruby Ring'

function textOf(page: Page, selector: string): Promise<string> {
  return page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.innerText.trim() ?? '', selector)
}

function dataOf(page: Page, selector: string, key: string): Promise<string> {
  return page.evaluate(([s, k]) => (document.querySelector(s) as HTMLElement | null)?.dataset[k] ?? '', [selector, key] as const)
}

async function openHome(page: Page): Promise<boolean> {
  await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
  await page.click(sel('nav-tradeskills'))
  return (await settle(() => countOf(page, HOME), (n) => n === 1, { timeoutMs: 20_000 })) === 1
}

/** The result row naming the item; -1 when the search has not listed it. */
async function resultAt(page: Page): Promise<number> {
  const names = await page.evaluate(([row, name]) => [...document.querySelectorAll(row)].map((r) => r.querySelector(name)?.textContent ?? ''), [RESULT, NAME] as const)
  return names.indexOf(ITEM)
}

async function firstLaunch(page: Page): Promise<boolean> {
  if (!check('Tradeskills Home opens', await openHome(page))) return false
  const empty = await settle(() => countOf(page, EMPTY), (n) => n === 1, { timeoutMs: 30_000 })
  check('Working towards is drawn with nothing wished, as one line', empty === 1, await textOf(page, EMPTY))
  check('…that says how to fill it', (await textOf(page, EMPTY)) === 'Star a recipe to add it to your wish list.')
  await page.fill(SEARCH, ITEM)
  const at = await settle(() => resultAt(page), (i) => i >= 0, { timeoutMs: 15_000 })
  if (!check('the search lists the item', at >= 0, ITEM)) return false
  const star = page.locator(RESULT).nth(at).locator(sel('tradeskill-plan-result-wish'))
  check('…and its row carries the wish star, not lit', (await star.count()) === 1 && (await star.getAttribute('data-wished')) === null)
  await star.click()
  const lit = await settle(() => star.getAttribute('data-wished'), (w) => w === 'true', { timeoutMs: 10_000 })
  check('a click lights the star', lit === 'true')
  const listed = await settle(() => textOf(page, `${ROW} ${NAME}`), (t) => t === ITEM, { timeoutMs: 20_000 })
  check('Working towards lists the starred item at once', listed === ITEM, listed)
  check('…with what one takes', (await textOf(page, `${ROW} ${sel('tradeskills-wished-materials')}`)) !== '')
  check('…and its row carries the lit star', (await dataOf(page, `${ROW} ${sel('tradeskills-wished-star')}`, 'wished')) === 'true')
  check('…and the empty line is gone', (await countOf(page, EMPTY)) === 0)
  return true
}

async function secondLaunch(page: Page): Promise<void> {
  if (!check('Tradeskills Home opens after a relaunch', await openHome(page))) return
  const listed = await settle(() => textOf(page, `${ROW} ${NAME}`), (t) => t === ITEM, { timeoutMs: 30_000 })
  check('the starred item is still under Working towards after a relaunch', listed === ITEM, listed)
  await page.click(`${ROW} ${sel('tradeskills-wished-star')}`)
  check("the row's star takes it off again", await settleGone(page, ROW, { timeoutMs: 10_000 }))
  check('…and the empty line comes back', (await settle(() => countOf(page, EMPTY), (n) => n === 1, { timeoutMs: 10_000 })) === 1)
}

/** One launch on the shared user data: run `steps`, keep artifacts on a failure, always close. */
async function onLaunch(log: ReturnType<typeof stageFixture>, userData: string, tag: string, steps: (page: Page) => Promise<boolean>): Promise<boolean> {
  const launch = await launchOnFixture(log, { userData })
  try {
    const page = await mainWindow(launch.app)
    const ok = await steps(page)
    if (failures.length) await dumpArtifacts(page, `tradeskill-wish-star-FAIL-${tag}`)
    return ok
  } finally {
    await launch.close()
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-overview.log')
  const userData = makeUserData()
  try {
    if (await onLaunch(log, userData, '1', firstLaunch)) {
      await onLaunch(log, userData, '2', async (page) => {
        await secondLaunch(page)
        return true
      })
    }
  } finally {
    await removeUserData(userData)
    await log.dispose()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
