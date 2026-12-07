/**
 * Headless Electron spec for THE CHAT TAB'S SOURCE PICKER (owner, 2026-12-06: "[Current log | Archive 1 | Archive 2 |
 * etc | All] So they can select what they want, and we can still maintain some sort of performance";
 * requirements/chat-tab.md). A guild line is written, Summarize and archive log is turned on and the log archived;
 * after a relaunch a new guild line goes into the fresh log. The Chat tab then offers Current log, Archive 1 and All:
 * the current log shows only the new line; Archive 1 is read on demand (a second engine folds the archive's chat)
 * and shows only the old one, and keeps it beside the segment as `<id>.chat.json`; All shows both. The rules are
 * tests/chatArchive.test.mts.
 *
 * Run: `npm run test:e2e -- chat-archive`.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const OLD = 'said before the archive'
const NEW = 'said in the fresh log'

interface Bridge {
  eq: Record<string, (...a: unknown[]) => Promise<{ ok?: boolean; message?: string }>>
}

function messages(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-row"] [data-testid="chat-message"]')].map((td) => td.textContent ?? ''))
}

const has = (list: readonly string[] | null, text: string): boolean => (list ?? []).some((m) => m.includes(text))

async function archiveTheLog(page: Page): Promise<boolean> {
  await page.evaluate(() => (window as unknown as Bridge).eq.setLogArchiveEnabled(true))
  const rotated = await page.evaluate(() => (window as unknown as Bridge).eq.logArchiveRotate())
  return check('the log is archived', rotated.ok === true, String(rotated.message))
}

async function pick(page: Page): Promise<void> {
  await page.click('[data-testid="nav-chat"]', { timeout: 30_000 })
  const live = await settle(() => messages(page), (m) => has(m, NEW), { timeoutMs: 45_000 })
  check('the current log shows the fresh line only', has(live, NEW) && !has(live, OLD), JSON.stringify(live))
  check('the picker offers Current log, Archive 1 and All', await page.isVisible('[data-testid="chat-source-archive-1"]').catch(() => false))
  await page.click('[data-testid="chat-source-archive-1"]')
  const old = await settle(() => messages(page), (m) => has(m, OLD), { timeoutMs: 120_000 })
  check('Archive 1 is read on demand and shows the old line only', has(old, OLD) && !has(old, NEW), JSON.stringify(old))
  await page.click('[data-testid="chat-source-all"]')
  const all = await settle(() => messages(page), (m) => has(m, OLD) && has(m, NEW), { timeoutMs: 30_000 })
  check('All shows both', has(all, OLD) && has(all, NEW), JSON.stringify(all))
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  const userData = makeUserData()
  log.append(`Malkil tells the guild, '${OLD}'`)
  let page: Page | null = null
  try {
    const first = await launchOnFixture(log, { userData })
    try {
      const p = await mainWindow(first.app)
      await p.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
      await archiveTheLog(p)
    } finally {
      await first.close()
    }
    log.append(`Kamas tells the guild, '${NEW}'`)
    const second = await launchOnFixture(log, { userData })
    try {
      page = await mainWindow(second.app)
      await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
      await pick(page)
      const dir = join(log.installDir, 'Logs', 'companion-archive')
      const caches = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.chat.json')) : []
      check('the archive’s chat is kept beside its segment', caches.length === 1, caches.join(', '))
      await page.screenshot({ path: 'test-results/chat-archive.png' })
      if (failures.length) await dumpArtifacts(page, 'chat-archive-FAIL')
    } finally {
      await second.close()
    }
  } finally {
    await removeUserData(userData)
    await log.dispose()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error', err)
  process.exitCode = 1
})
