/**
 * Headless Electron test of how many of an item the Quests tab asks for (2026-12-16: never too few, the player sells the
 * rest): Totemic Armor's eight Dufrenite with one held, the one piece that can be handed in now, and every step of the
 * longest pages on screen. WIRING ONLY; the rules are tests/questsShortCounts.test.mts.
 *
 * Run: `npm run test:e2e -- quest-counts`. Set `EQ_E2E_SHOTS=<folder>` for pictures.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'
import { capture, resize, type App } from './questEarlierShots.mjs'
import { nodeSel, openQuest } from './questsSteps.mjs'

const TOTEMIC = 'Totemic Armor Quests'

const text = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)
const attr = (page: Page, sel: string, name: string): Promise<string> => page.evaluate(([s, n]) => document.querySelector(s)?.getAttribute(n) ?? '', [sel, name] as const)

/** One of each thing the Totemic Boots take, and no more. */
function stageInventory(log: FixtureLog): void {
  const rows = ['Banded Boots', 'Dufrenite', 'Terror Spines', "Chief's Tongue"].map((name, i) => [`General ${String(i + 1)}`, name, String(2000 + i), '1', '0'].join('\t'))
  writeFileSync(join(log.installDir, 'Primitive_freeport-Inventory.txt'), [['Location', 'Name', 'ID', 'Count', 'Slots'].join('\t'), ...rows].join('\n'))
}

async function open(page: Page, name: string): Promise<boolean> {
  if ((await page.$('[data-testid="quests-to-list"]')) !== null) await page.click('[data-testid="quests-to-list"]')
  await page.waitForSelector('[data-testid="quests-chip-epic"]', { timeout: 15_000 })
  const epic = name.endsWith(' Epic Quest')
  if ((await page.getAttribute('[data-testid="quests-chip-epic"]', 'aria-pressed')) !== String(epic)) await page.click('[data-testid="quests-chip-epic"]')
  if (!check(`${name} opens`, await openQuest(page, name))) return false
  await page.click('[data-testid="quest-mode-graph"]').catch(() => undefined)
  return page.waitForSelector('[data-testid="quest-node"]', { timeout: 15_000 }).then(() => true, () => false)
}

async function stepTotemic(app: App, page: Page): Promise<void> {
  if (!(await open(page, TOTEMIC))) return
  const gem = await settle(() => text(page, nodeSel('i:dufrenite')), (t) => t.includes('1 / 8'), { timeoutMs: 15_000 })
  check('Dufrenite: one held of the eight the set takes', gem.includes('1 / 8'), gem)
  const boots = nodeSel(`r:${TOTEMIC}#totemic boots`)
  check('the boots, which take one, can be handed in now', (await attr(page, boots, 'data-state')) === 'ready', `${await attr(page, boots, 'data-state')}: ${await text(page, boots)}`)
  const bracer = nodeSel(`r:${TOTEMIC}#totemic bracers`)
  check('the bracer is still to do', (await attr(page, bracer, 'data-state')) === 'todo', await attr(page, bracer, 'data-state'))
  await capture(app, page, 'counts-totemic')
}

/** A page with more steps under one box than the old limit of 16: every one is drawn, none is only counted. */
async function stepLongPages(app: App, page: Page): Promise<void> {
  for (const [name, least] of [['Beastlord Epic Quest', 50], ['The Worldly Path', 90]] as const) {
    if (!(await open(page, name))) continue
    const boxes = await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="quest-node"]').length), (n) => n >= least, { timeoutMs: 15_000 })
    const all = await page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-node"]')].map((n) => n.textContent ?? '').filter((t) => /\+\d+ more$/.test(t)))
    check(`${name}: every step has its box`, boxes >= least && all.length === 0, `${String(boxes)} boxes; ${all.slice(0, 2).join(' | ')}`)
    await capture(app, page, `counts-${name.replace(/\W+/g, '-')}`)
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  stageInventory(log)
  const userData = makeUserData()
  try {
    const app = await launchOnFixture(log, { userData })
    try {
      const page = await mainWindow(app.app)
      await resize(app.app, 1900, 1500)
      await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
      await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
      await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-row"], [data-testid="quests-to-list"]') !== null), (h) => h, { timeoutMs: 60_000 })
      await stepTotemic(app.app, page)
      await stepLongPages(app.app, page)
      if (failures.length) await dumpArtifacts(page, 'quest-counts-FAIL')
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
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
