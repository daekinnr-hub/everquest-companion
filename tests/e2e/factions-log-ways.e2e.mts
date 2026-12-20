/**
 * Headless Electron integration test for THE PLAYER'S OWN LOG AS A WAY TO RAISE A FACTION (owner, 2026-12-17: "if
 * they kill something that generate positive faction or 'can't get any better' we should make sure we record that as
 * a source right? if missing from the wiki, the wiki gaps would already have this data, easy to pull in then no?").
 *
 * WIRING ONLY (WORKFLOW.md, "What belongs in e2e"): the engine's kill-faction pairs (the `gaps` module Wiki Gaps
 * reads) reach the Factions tab's best line and Ways list with no log read of its own. Staged: a faction dump with
 * Exiled Frogloks and Frogloks of Kunark, which no wiki quest or mob page raises; a kill whose faction line raised
 * Exiled Frogloks by 3, and one whose line said it "could not possibly get any better". Checked: Exiled Frogloks'
 * best line names the log's kill and says so, its Ways list has both kills marked "seen in your log", and Frogloks of
 * Kunark says "No known way to raise this". Which pairs are ways, the at-max line, the hidden count and the words are
 * unit-tested in tests/factionLogWays.test.mts.
 */
import { copyFileSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'

const sel = (id: string): string => `[data-testid="${id}"]`
const EXILED = 'Exiled Frogloks'
const KUNARK = 'Frogloks of Kunark'

let APP: ElectronApplication | null = null

/** A picture of the hidden window at 1100 px wide (docs/community/agent/WORKFLOW.md, "Screenshots of the hidden app"). */
async function shoot(p: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '' || APP === null) return
  try {
    const win = await APP.browserWindow(p)
    const b64 = await win.evaluate(async (w) => {
      w.setContentSize(1100, 760)
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      for (const ms of [300, 300]) {
        w.webContents.invalidate()
        await w.webContents.capturePage(rect, { stayHidden: true })
        await new Promise((r) => setTimeout(r, ms))
      }
      w.webContents.invalidate()
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (e) {
    console.log(`shot ${name} failed: ${String(e)}`)
  }
}

/** The fixture dump with both factions touched (an untouched row is hidden by default) and Frogloks of Kunark added. */
function stageFactionDump(log: FixtureLog, at: Date): void {
  const path = join(log.installDir, 'Primitive_freeport-WAR-Factions.txt')
  copyFileSync(join(import.meta.dirname, '..', 'fixtures', 'Drywrought_oggok-WAR-Factions.txt'), path)
  const text = readFileSync(path, 'utf8').replace(/^(\d+)\tExiled Frogloks\t0\t2000$/m, '$1\tExiled Frogloks\t50\t1950')
  writeFileSync(path, `${text.trimEnd()}\n9901\t${KUNARK}\t100\t1900\n`)
  utimesSync(path, at, at)
}

/** The rows' text, after a search. */
async function rowText(page: Page, query: string, want: (t: string) => boolean): Promise<string> {
  await page.fill('input[data-testid="factions-search"]', query)
  return settle(
    () => page.evaluate(() => [...document.querySelectorAll('[data-testid^="factions-row-"]')].map((r) => r.textContent ?? '').join(' || ')),
    want,
    { timeoutMs: 60_000 }
  )
}

async function logWay(page: Page): Promise<void> {
  const text = await rowText(page, EXILED, (t) => t.includes('seen in your log'))
  console.log('[factions-log-ways] row', text)
  check('a faction only the log raises names the log\'s kill on its best line', /Best: a sarnak recruit, 649 kills/.test(text) && text.includes('seen in your log'), text)
  await page.click('[data-testid^="factions-row-"]', { timeout: 30_000 })
  const ways = await settle(
    () => page.evaluate(() => [...document.querySelectorAll('[data-testid="factions-way"]')].map((r) => r.textContent ?? '')),
    (w) => w.length >= 2,
    { timeoutMs: 30_000 }
  )
  console.log('[factions-log-ways] ways', JSON.stringify(ways))
  check('the Ways list has both log kills, each marked seen in your log', ways.length === 2 && ways.every((w) => w.includes('seen in your log')), JSON.stringify(ways))
  check('the at-max line is a way with no amount', ways.some((w) => w.includes('a goblin warrior') && w.includes('+?') && w.includes('your log: 1 kill')), JSON.stringify(ways))
  await shoot(page, 'factions-log-only-way')
  await killsTab(page, ways.length)
  await page.click('[data-testid^="factions-row-"]', { timeout: 30_000 })
}

/** The Kills tab agrees with Best ways: its count and its families are the same two log kills, tagged. */
async function killsTab(page: Page, ways: number): Promise<void> {
  const count = await page.evaluate(() => document.querySelector('[data-testid="factions-raise-kills"]')?.textContent ?? '')
  check('the Kills count equals the kill ways Best ways lists', count === `Kills${String(ways)}`, count)
  await page.click('[data-testid="factions-raise-kills"]', { timeout: 30_000 })
  const groups = await settle(
    () => page.evaluate(() => [...document.querySelectorAll('[data-testid="factions-kill-group"]')].map((r) => r.textContent ?? '')),
    (g) => g.length >= ways,
    { timeoutMs: 30_000 }
  )
  console.log('[factions-log-ways] kills', JSON.stringify(groups))
  check('the Kills tab lists the same log kills, tagged seen in your log', groups.length === ways && groups.every((g) => g.includes('seen in your log') && g.includes('your log: 1 kill')), JSON.stringify(groups))
  check('…with the log\'s gain, or +? from the at-max line', groups.some((g) => g.startsWith('+3')) && groups.some((g) => g.startsWith('+?')), JSON.stringify(groups))
  await shoot(page, 'factions-log-only-way-2')
  await page.click('[data-testid="factions-raise-best"]', { timeout: 30_000 })
}

async function noWay(page: Page): Promise<void> {
  const text = await rowText(page, KUNARK, (t) => t.includes(KUNARK) && !t.includes('looking for ways'))
  console.log('[factions-log-ways] kunark', text)
  check('a faction nothing raises says there is no known way to raise it', text.includes('No known way to raise this') && !text.includes('with these filters'), text)
  await shoot(page, 'factions-no-known-way')
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  const now = Date.now()
  stageFactionDump(log, new Date(now - 2 * 3600_000))
  // Each faction line just before its kill's death line, the same second (MEASURED.md "Faction"). The at-max line is
  // before the dump, so the standing stays the dump's (+3): an at-max line after it would pin the row at max.
  log.appendAt(new Date(now - 3 * 3600_000), `Your faction standing with ${EXILED} could not possibly get any better.`, 'You have slain a goblin warrior!')
  log.appendAt(new Date(now - 60 * 60_000), `Your faction standing with ${EXILED} has been adjusted by 3.`, 'You have slain a sarnak recruit!')
  const userData = makeUserData()
  try {
    const { app, close } = await launchOnFixture(log, { userData })
    APP = app
    try {
      const page = await mainWindow(app)
      const errors: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      page.on('pageerror', (e) => errors.push(String(e)))
      await page.waitForSelector(sel('nav-overview'), { timeout: 60_000 })
      await page.click(sel('nav-factions'), { timeout: 30_000 })
      await logWay(page)
      await noWay(page)
      check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
      if (failures.length) await dumpArtifacts(page, 'factions-log-ways-FAIL')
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
