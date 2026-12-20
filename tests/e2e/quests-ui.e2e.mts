/**
 * Headless Electron integration test for the Quests tab's 2026-12-05 UI batch (owner): the Kunark epics banner,
 * the list's foot linking eqlwiki.com, the ONE Factions panel on the quest page and the Plan ("Needs" a section
 * of its own, a need per line), the side panel's header doors and its edge, full width and dock below, and an
 * item shown by its real name. WIRING ONLY (WORKFLOW.md, "What belongs in e2e"); the logic is unit-tested
 * (questsFactionPanel, dockPanel, questsEpicsBanner, questPackSpelling). Steps: questUiSteps.mts. Also the Trials of
 * Cabilis chip, row label and Currently Unknown step (2026-12-18, questTrialsSteps.mts).
 *
 * Run: `npm run test:e2e -- quests-ui`. Set `EQ_E2E_SHOTS=<folder>` for screenshots to look at; nothing asserts on them.
 */
import { copyFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'
import { expectNoBrokenWords } from './layoutGuards.mjs'
import { stepEpicsBanner, stepFactionPanel, stepFootLink, stepFullerRedirect, stepGuideDock, stepKunarkGiveMerge, stepMetNeeds, stepPlanFactionPanel, stepRealNames } from './questUiSteps.mjs'
import { stepTrials } from './questTrialsSteps.mjs'

/** The quests spec's faction dump (quests.e2e.mts), so a need reads met or not met. */
function stageFactionDump(log: FixtureLog): void {
  const at = join(log.installDir, 'Primitive_freeport-WAR-Factions.txt')
  copyFileSync(join(import.meta.dirname, '..', 'fixtures', 'Drywrought_oggok-WAR-Factions.txt'), at)
  const now = new Date()
  utimesSync(at, now, now)
}

async function openTab(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  const rows = await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="quests-row"]').length), (n) => n > 0, { timeoutMs: 60_000 })
  const ok = check('the Quests tab mounts from the nav and lists quests', rows > 0, `rows=${String(rows)}`)
  if (ok) await expectNoBrokenWords(page, '[data-testid="app-content"]', 'Quests')
  return ok
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  stageFactionDump(log)
  const userData = makeUserData()
  try {
    const app = await launchOnFixture(log, { userData })
    try {
      const page = await mainWindow(app.app)
      await app.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.setContentSize(1600, 1000)))
      await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
      if (!(await openTab(page))) throw new Error('the Quests tab never listed quests - nothing below can be asserted')
      await stepEpicsBanner(page)
      await stepFootLink(page)
      await stepTrials(page)
      await stepRealNames(page)
      await stepFactionPanel(page)
      await stepGuideDock(page)
      await stepPlanFactionPanel(page)
      await stepMetNeeds(page)
      await stepFullerRedirect(page)
      // last: it unticks and ticks Kunark in the throwaway profile's Expansions
      await stepKunarkGiveMerge(page)
      if (failures.length) await dumpArtifacts(page, 'quests-ui-FAIL')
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
