/**
 * The epic keep list's WIRING (owner, 2026-12-04, asked "Should the app warn before you sell or destroy
 * any epic item, even for epics not in your plan?": "yes, any epic, configurable ... show all and they
 * can remove what they don't want"). The words, the counts, which pages are epics and the one-warning
 * rule are unit-tested (tests/questsEpicKeep.test.mts); this proves the pieces meet in the real app:
 *
 *   1. With an EMPTY plan, the item watcher is mounted (the list is on by default): a looted epic item
 *      the plan does not hold raises the Keep note in the epic list's words. The loot is the game's
 *      name, `Head of Sir Edwin Motte`, for the Necromancer epic page's `Head` (the pack's kill drop).
 *   2. The quest list's door for an empty plan opens the Plan page with the Epic keep list fold open:
 *      one row per epic, at least the 18 of today's data.
 *   3. Unticking an epic and the whole list's switch reach the stored Quests view choices.
 *   4. With the switch off and the plan empty, a looted epic item raises nothing.
 */

import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, pickSkyCountSource, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, type FixtureLog } from './logFixture.mjs'

interface FiresBridge {
  getAppFires: () => Promise<Record<string, { matchedText: string }[]>>
}
const fires = (page: Page, id: string): Promise<string[]> =>
  page.evaluate(async (k) => ((await (window as unknown as { eq: FiresBridge }).eq.getAppFires())[k] ?? []).map((f) => f.matchedText), id)

const stored = (page: Page): Promise<{ on?: boolean; offEpics?: string[] }> =>
  page.evaluate(() => {
    try {
      return (JSON.parse(localStorage.getItem('eq.quests.viewPrefs') ?? '{}') as { epicKeep?: { on?: boolean; offEpics?: string[] } }).epicKeep ?? {}
    } catch {
      return {}
    }
  })

/**
 * Held counts default to the export only (owner, 2026-12-06), so a looted item not yet exported reads 0 held. This spec is
 * about the Keep note's words, so it counts the loot too: Both, still offered on the Sky tab (the one stored pick).
 */
async function stepCountBoth(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-posky"]', { timeout: 30_000 })
  const bar = await page.waitForSelector('[data-testid="posky-count-source"]', { timeout: 60_000 }).then(
    () => true,
    () => false
  )
  if (!check('the Sky tab opens on its Count items from pick', bar)) return false
  return pickSkyCountSource(page, 'both')
}

async function stepWarnsWithoutPlan(page: Page, log: FixtureLog): Promise<void> {
  log.append("--You have looted a Head of Sir Edwin Motte from Sir Edwin Motte's corpse.--")
  const keep = await settle(() => fires(page, 'quest-item-keep'), (f) => f.length > 0, { timeoutMs: 45_000 })
  check('with an empty plan, a looted epic item raises the Keep note', keep.length > 0, keep.join(' | '))
  check('…in the epic keep list\'s words, naming the epic', keep.some((t) => t.startsWith('Keep (epic): Head, 1 of 1 for Necromancer Epic Quest (epic keep list)')), keep.join(' | '))
}

async function stepFold(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  await page.waitForSelector('[data-testid="quests-view"]', { timeout: 60_000 })
  const door = await page.waitForSelector('[data-testid="quests-open-epics"]', { timeout: 30_000 }).then(() => true, () => false)
  if (!check('an empty plan offers the Epic keep list door on the quest list', door)) return false
  await page.click('[data-testid="quests-open-epics"]')
  const open = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-epic-keep"]')?.getAttribute('data-open') ?? ''), (s) => s === 'true', { timeoutMs: 20_000 })
  check('…which opens the Plan page with the fold open', open === 'true', open)
  const rows = await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="quest-epic-keep-row"]').length), (n) => n >= 18, { timeoutMs: 15_000 })
  check('the fold lists every epic, one row each', rows >= 18, String(rows))
  return rows > 0
}

async function stepChoice(page: Page): Promise<void> {
  await page.click('[data-testid="quest-epic-keep-row"][data-page="Warrior Epic Quest"] input[type="checkbox"]')
  const off = await settle(() => stored(page), (s) => (s.offEpics ?? []).includes('Warrior Epic Quest'), { timeoutMs: 10_000 })
  check('unticking an epic is stored with the Quests view choices', (off.offEpics ?? []).includes('Warrior Epic Quest'), JSON.stringify(off))
  await page.click('[data-testid="quest-epic-keep-switch"] input')
  const now = await settle(() => stored(page), (s) => s.on === false, { timeoutMs: 10_000 })
  check('the switch turns the whole list off, stored', now.on === false, JSON.stringify(now))
  const shown = await page.evaluate(() => document.querySelector('[data-testid="quest-epic-keep"]')?.getAttribute('data-on') ?? '')
  check('…and the fold says so', shown === 'false', shown)
}

async function stepQuietWhenOff(page: Page, log: FixtureLog): Promise<void> {
  const before = (await fires(page, 'quest-item-keep')).length
  log.append('--You have looted a Silver Disc from an azarack\'s corpse.--')
  // Nothing to wait on but time: the first warning above came in well under this.
  await page.waitForTimeout(6_000)
  const after = (await fires(page, 'quest-item-keep')).length
  check('with the list off and no plan, a looted epic item raises nothing', after === before, `${String(before)} -> ${String(after)}`)
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close, log } = await launchOnFixture('e2e-copy.log')
  const page = await mainWindow(app)
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  try {
    await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
    if (await stepCountBoth(page)) await stepWarnsWithoutPlan(page, log)
    if (await stepFold(page)) {
      await stepChoice(page)
      await stepQuietWhenOff(page, log)
    }
    check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'epic-keep')
    await close()
  }
  reportRun()
}

void main()
