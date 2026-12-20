/**
 * THE LOOT TAB'S ZONE BOX (PR #28, alathon, 2026-12-10), in a hidden window. The filter is unit-tested
 * (tests/lootSlice.test.mts); what only a window proves, over drops this spec writes to the log itself:
 *
 *   1. the box lists a zone once though the log names two tiers of it;
 *   2. picking it leaves only that zone's drops, from both tiers, and the slice line names it;
 *   3. Clear filters brings every drop back.
 *
 * Run: `npm run test:e2e -- loot-zone`. EQ_E2E_SHOTS=<dir> keeps a picture.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stamp } from './logFixture.mjs'

const id = (s: string): string => `[data-testid="${s}"]`
const BOX = `${id('loot-zone')} input`
const LINES = [
  'You have entered The Skyfire Mountains.',
  '--You have looted a Zone Box Token One from a wyvern corpse.--',
  'You have entered The Skyfire Mountains - Group 2 (Adaptive).',
  '--You have looted a Zone Box Token Two from a wyvern corpse.--',
  'You have entered The Dreadlands.',
  '--You have looted a Zone Box Token Three from a yeti corpse.--'
]

const tokens = (page: Page): Promise<string[]> =>
  page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => /Token (\w+)/.exec(e.textContent ?? '')?.[1] ?? 'other').sort(), id('loot-item-name'))
const listIs = (page: Page, want: (t: string[]) => boolean): Promise<boolean> => settle(() => tokens(page), want, { timeoutMs: 20_000 }).then(want)

async function shoot(app: ElectronApplication, page: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  const win = await app.browserWindow(page)
  const b64 = await win.evaluate(async (w) => {
    w.webContents.invalidate()
    await new Promise((r) => setTimeout(r, 400))
    const b = w.getContentBounds()
    return (await w.webContents.capturePage({ x: 0, y: 0, width: b.width, height: b.height }, { stayHidden: true })).toPNG().toString('base64')
  })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
}

async function steps(app: ElectronApplication, page: Page): Promise<void> {
  await page.waitForSelector(id('nav-loot'), { timeout: 60_000 })
  await page.click(id('nav-loot'))
  check('the new drops are listed', await listIs(page, (t) => ['One', 'Two', 'Three'].every((x) => t.includes(x))))
  const before = (await tokens(page)).length

  await page.click(BOX)
  await page.fill(BOX, 'skyfire')
  const options = await settle(() => page.evaluate(() => [...document.querySelectorAll('[role="option"]')].map((e) => e.textContent ?? '')), (o) => o.length > 0, { timeoutMs: 10_000 })
  check('two tiers of a zone are one choice', options.join('|') === 'The Skyfire Mountains', options.join('|'))
  await page.click('[role="option"]')
  check('only that zone is listed, both tiers', await listIs(page, (t) => t.join() === 'One,Two'), (await tokens(page)).join())
  const text = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? '', id('loot-list'))
  check('the page says which zone, at every tier', text.includes('The Skyfire Mountains, every tier'))
  await shoot(app, page, 'loot-zone')

  await page.getByRole('button', { name: /clear filters/i }).click()
  check('Clear filters brings every drop back', await listIs(page, (t) => t.length === before))
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, log, close } = await launchOnFixture('e2e-deep-link.log')
  try {
    const page = await mainWindow(app)
    appendFileSync(log.logPath, `${LINES.map((l) => `${stamp(new Date())} ${l}`).join('\n')}\n`)
    await steps(app, page)
    if (failures.length) await dumpArtifacts(page, 'loot-zone-FAIL')
  } finally {
    await close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
