/**
 * THE READ STILL GOING IS NEVER SILENT (owner, 2026-12-05). After a relaunch the Quests graph showed
 * "Kill Lord Grimrot" unticked while the engine re-read his 99 MB log, then ticked it: "it must
 * have been loading? ... there was ZERO indication something was loading still".
 *
 * WIRING ONLY (the rule is tests/logStillReading.test.mts): a launch on a large log shows the bar
 * under the title bar ("Reading your log…") and, on the Quests tab, the note above the graph while
 * the Grimrot step is not yet ticked; once the engine is live both are gone and the step's From your
 * log line says the kill was seen in the log (Garer, the pet, lands the killing blow). A kill for its drops ticks only once they are held, and held counts
 * come from the inventory export (owner, 2026-12-06), so the player then exports what he looted and
 * the step ticks. No export at launch: one holding the drops would tick the step before the read
 * ends, and the still-reading half needs it unticked.
 * The Factions tab's note is checked when the read is still going by the time the spec gets there.
 *
 * The log: tests/fixtures/quest-kill-credit.log (the owner's Grimrot lines, scrubbed) with about
 * LOG_MB of earlier play in front of it, written at run time (bigLogFixture.mts), and the corpse
 * loot that ticks the kill appended last. `EQ_E2E_SHOTS=<folder>` keeps pictures for a person.
 *
 * Run: `npm run test:e2e -- log-reading-indicator`
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, note, reportRun, settle, settleGone } from './appHarness.mjs'
import { closeWindows, mainWindow } from './appWindow.mjs'
import { stageBigLog } from './bigLogFixture.mjs'
import { settleServing, tapOutput } from './engineSteps.mjs'
import { launchOnFixture, stamp, writeInventoryItems } from './logFixture.mjs'
import { NODE, nodeSel, openQuest } from './questsSteps.mjs'
import { LOG_READING_BAR, LOG_STILL_READING } from '../../src/shared/logReadWords'

/** Big enough that the release engine reads for several seconds (about 9 s measured on 60 MB). */
const LOG_MB = 60
const BAR = '[data-testid="engine-launch-reading"], [data-testid="engine-launch-progress"]'
const NOTE = '[data-testid="log-still-reading"]'
const CORPSE_LOOT = "--You have looted a Burning Soul of the Pestilent from Lord Grimrot's corpse.--"
/** What Lord Grimrot's kill step is for: its drops, held per the export (the fixture loots both). */
const GRIMROT_DROPS = ['Burning Soul of the Pestilent', 'Pestilence Scythe']

/** A picture of the hidden window, the WORKFLOW.md way (capturePage, twice, animations off). */
async function shot(app: ElectronApplication, page: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  try {
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' })
    const win = await app.browserWindow(page)
    const b64 = await win.evaluate(async (w) => {
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      w.webContents.invalidate()
      await w.webContents.capturePage(rect, { stayHidden: true })
      await new Promise((r) => setTimeout(r, 250))
      w.webContents.invalidate()
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (err) {
    console.log(`shot ${name}: ${String(err)}`)
  }
}

/**
 * Latch the first text of the bar and the note the moment each appears (a poll could miss one).
 * Every function in the evaluated body is an anonymous argument: tsx's keepNames turns a named one
 * into a `__name()` call the page does not have (WORKFLOW.md, screenshots of the hidden app).
 */
async function armLatch(page: Page): Promise<void> {
  await page.evaluate(
    ([bar, noteSel]) => {
      const store = window as unknown as { __eqcBar?: string | null; __eqcNote?: string | null }
      store.__eqcBar = null
      store.__eqcNote = null
      new MutationObserver(() => {
        const b = document.querySelector(bar)
        const n = document.querySelector(noteSel)
        if (b !== null && store.__eqcBar === null) store.__eqcBar = (b as HTMLElement).innerText
        if (n !== null && store.__eqcNote === null) store.__eqcNote = (n as HTMLElement).innerText
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
      const first = document.querySelector(bar)
      if (first !== null) store.__eqcBar = (first as HTMLElement).innerText
    },
    [BAR, NOTE] as const
  )
}

const latched = (page: Page, key: '__eqcBar' | '__eqcNote'): Promise<string | null> =>
  page.evaluate((k) => (window as unknown as Record<string, string | null | undefined>)[k] ?? null, key)

const grimrotAttr = (page: Page, attr: string): Promise<string | null> =>
  page.evaluate(
    ([node, a]) => [...document.querySelectorAll(`${node}[data-kind="kill"]`)].find((e) => (e.textContent ?? '').includes('Lord Grimrot'))?.getAttribute(a) ?? null,
    [NODE, attr] as const
  )

const grimrotState = (page: Page): Promise<string | null> => grimrotAttr(page, 'data-state')

/** Open the Grimrot step's panel and read its "From your log" line once it says `want`. */
async function grimrotLogLine(page: Page, want: string): Promise<string> {
  const key = await grimrotAttr(page, 'data-key')
  if (key === null) return '(no Kill Lord Grimrot step)'
  await page.click(nodeSel(key))
  await page.waitForSelector('[data-testid="quest-node-panel"]', { timeout: 10_000 })
  const text = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-log"]')?.textContent ?? ''), (t) => t.includes(want), { timeoutMs: 30_000 })
  await page.keyboard.press('Escape')
  return text
}

const present = (page: Page, sel: string): Promise<boolean> => page.evaluate((s) => document.querySelector(s) !== null, sel)

/** While the log is read: the Quests tab says so above an unticked step. */
async function stepWhileReading(app: ElectronApplication, page: Page): Promise<void> {
  const bar = await settle(() => latched(page, '__eqcBar'), (t) => t !== null, { timeoutMs: 30_000 })
  check('while the engine reads the log, the bar under the title bar is up', bar !== null, bar ?? 'never appeared')
  check('...and says "Reading your log…"', (bar ?? '').includes(LOG_READING_BAR), (bar ?? '').slice(0, 120))
  await page.click('[data-testid="nav-quests"]')
  if (!check('The Torrid Corruptor opens', await openQuest(page, 'The Torrid Corruptor'))) return
  const noted = await settle(() => present(page, NOTE), (up) => up, { timeoutMs: 20_000 })
  const state = await grimrotState(page)
  const barUp = await present(page, BAR)
  if (noted && state !== 'done') await shot(app, page, 'quests-while-reading')
  check('the Quests tab shows the still-reading note while its log replies are not in', noted)
  check('...over a Kill Lord Grimrot step not yet ticked (not shown as final)', noted && state !== 'done', `step ${String(state)}, bar ${String(barUp)}`)
  const text = await latched(page, '__eqcNote')
  check('...with the note\'s words', text === LOG_STILL_READING, text ?? '(none)')
}

/** The Factions tab, if the read is still going when the spec gets there. */
async function stepFactions(app: ElectronApplication, page: Page): Promise<void> {
  if (!(await present(page, BAR))) {
    note('the read landed before the Factions tab was opened: its note was not checked on this run')
    return
  }
  await page.click('[data-testid="nav-factions"]')
  const noted = await settle(() => present(page, NOTE), (up) => up, { timeoutMs: 5_000 })
  if (!(await present(page, BAR)) && !noted) {
    note('the read landed while the Factions tab opened: its note was not checked on this run')
    return
  }
  if (noted) await shot(app, page, 'factions-while-reading')
  check('the Factions tab shows the still-reading note while the log is read', noted)
}

/** Once live: the bar and the note are gone and the log's kill is on the step; the export of its drops ticks it. */
async function stepLive(app: ElectronApplication, page: Page, served: boolean, installDir: string): Promise<void> {
  check('the engine went live on the large log', served)
  await page.click('[data-testid="nav-quests"]')
  const barGone = await settleGone(page, BAR, { timeoutMs: 20_000 })
  check('once live, the bar is gone', barGone)
  const said = await grimrotLogLine(page, '(seen in your log)')
  check("...Kill Lord Grimrot's From your log says the kill was seen in the log", said.includes('(seen in your log)'), said)
  const noteGone = await settleGone(page, NOTE, { timeoutMs: 20_000 })
  check('...and the note is gone', noteGone)
  // the player exports what he looted (held counts come from the export only, owner 2026-12-06)
  writeInventoryItems(installDir, GRIMROT_DROPS)
  const ticked = await settle(() => grimrotState(page), (s) => s === 'done', { timeoutMs: 30_000 })
  check('...and, its drops in the export, the step ticks', ticked === 'done', String(ticked))
  await shot(app, page, 'quests-live')
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageBigLog('quest-kill-credit.log', LOG_MB)
  appendFileSync(log.logPath, `${stamp(new Date(Date.UTC(2026, 11, 5, 16, 0, 0)))} ${CORPSE_LOOT}\n`)
  const launch = await launchOnFixture(log, { waitForEngine: false })
  const out = tapOutput(launch.app)
  try {
    const page = await mainWindow(launch.app)
    await armLatch(page)
    await stepWhileReading(launch.app, page)
    await stepFactions(launch.app, page)
    const served = (await settleServing(out, 0, 120_000)) !== null
    await stepLive(launch.app, page, served, log.installDir)
    if (failures.length > 0) await dumpArtifacts(page, 'log-reading-indicator')
    await closeWindows(launch.app)
  } finally {
    await launch.close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
