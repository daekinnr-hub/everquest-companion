// A step of tests/e2e/quests.e2e.mts (owner, 2026-12-03): a hand-in written to the log with a faction
// line in its trade reaches the step's panel ("From your log" names the faction), the hit the page ties
// to no step wears the step's mark "seen in your log", and the panel's wiki doors are plain eqlwiki
// links. WIRING ONLY: the trade window is turnins.rs's tests, the words and the pin tests/questsLogHits.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import type { FixtureLog } from './logFixture.mjs'
import { nodeSel } from './questsSteps.mjs'

/** Brother Hayle's Sealed Note step of Zimel's Blades (SoulFire); its page raises Priests of Life at no step. */
const NOTE_KEY = 'i:note'
const NOTE_TRADE = ['You offered 1 Sealed Note to Brother Hayle.', 'Your faction standing with Priests of Life has been adjusted by 5.', 'You complete the trade with Brother Hayle.']

const textOf = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)

export async function stepHandInFactions(page: Page, log: FixtureLog): Promise<void> {
  log.append(...NOTE_TRADE)
  const state = await settle(() => page.evaluate((s) => document.querySelector(s)?.getAttribute('data-state') ?? null, nodeSel(NOTE_KEY)), (s) => s === 'done', { timeoutMs: 30_000 })
  if (!check('a logged hand-in marks its step done', state === 'done', String(state))) return
  await page.click(nodeSel(NOTE_KEY))
  await page.waitForSelector('[data-testid="quest-node-panel"]', { timeout: 10_000 })
  const said = await settle(() => textOf(page, '[data-testid="quest-node-log-factions"]'), (t) => t !== '', { timeoutMs: 10_000 })
  check("the step's From your log names the trade's faction line", said.includes('Priests of Life +5'), said)
  const marks = await textOf(page, '[data-testid="quest-node-marks-panel"]')
  check('the page hit tied to no step is pinned to it, seen in your log', marks.includes('Raises Priests of Life (+5) (seen in your log)'), marks)
  // owner 2026-12-07, "can we list our current faction next to this?": each raise / lower line carries "yours ..."
  const yours = await page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-node-marks-panel"] [data-testid="quest-faction-yours"]')].map((e) => `${e.textContent ?? ''}|${e.getAttribute('title') ?? ''}`))
  check('each raise / lower line shows your standing with a hover', yours.length > 0 && yours.every((y) => /^yours (max|min|\?|-?\d+ \/ -?\d+)\|.+/.test(y)), yours.join(' ; '))
  // the "To max" box (drawn only when the export holds the raised faction below its cap) reads the hit the log just
  // showed for this hand-in, not the page's. One logged hit is no proof the turn-in repeats (2026-12-08), so it
  // draws no count: it says what the hit gave and "No sign it repeats." (the count itself: tests/questFactionToMax)
  const toMax = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="quest-node-marks-panel"] [data-testid="quest-tomax"]')
    return box === null ? null : { head: box.querySelector('[data-testid="quest-tomax-headline"]')?.textContent ?? '', from: box.querySelector('[data-testid="quest-tomax-note"]')?.getAttribute('data-per-from') ?? '', text: box.textContent ?? '' }
  })
  if (toMax !== null) check('the To max box reads the logged hit and, with one hit, draws no count', toMax.head === '' && toMax.from === 'log' && toMax.text.includes('No sign it repeats.'), JSON.stringify(toMax))
  const links = await page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-node-panel"] a[data-testid="quest-wiki-link"], [data-testid="quest-node-panel"] a[data-testid="quest-no-source-wiki"]')].map((a) => a.getAttribute('href') ?? ''))
  check('the panel carries wiki doors, each an eqlwiki page link', links.length > 0 && links.every((h) => h.startsWith('https://eqlwiki.com/')), links.join(' '))
  await page.keyboard.press('Escape')
}
