// respawnLateSteps - A CLOCK WHOSE ZONE YOU LEFT IS A RANGE (fork #33): killed, out of the zone for ten
// minutes, back before it is due. The arithmetic is tests/respawnLate.test.mts and the time out is
// engine/crates/fold/tests/respawn_away_lines.rs; what only the app can show is that the engine's
// time out reaches the Timers tab and the Respawn overlay, and that both draw the same two times whole.
//
// The lines are stamped in the past so the ten minutes need no waiting.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import type { FixtureLog } from './logFixture.mjs'

/** Killed by nothing else in the spec, and no page states its respawn: the two kills give 21m 30s. */
const MOB = 'crypt caretaker'
const ZONE = 'The Ruins of Sebilis 3 (Fused)'
const RANGE = /\d+:\d\d to \d+:\d\d/

const rowText = (page: Page, testid: string): Promise<string> =>
  page.evaluate(
    ([id, mob]) => (document.querySelector(`[data-testid="${id}"][data-respawn-mob="${mob}"]`) as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '',
    [testid, MOB]
  )

/** Nothing on the row's clock is cut off. */
const clockWhole = (page: Page, row: string, clock: string): Promise<boolean> =>
  page.evaluate(
    ([r, c, mob]) => {
      const el = document.querySelector(`[data-testid="${r}"][data-respawn-mob="${mob}"] [data-testid="${c}"]`)
      return el !== null && el.scrollWidth <= el.clientWidth + 1 && el.getClientRects().length === 1
    },
    [row, clock, MOB]
  )

export async function stepRangeAfterAStepOut(page: Page, log: FixtureLog, overlay: Page | null): Promise<void> {
  const ago = (min: number): Date => new Date(Date.now() - min * 60_000)
  log.appendAt(ago(45), `You have entered ${ZONE}.`)
  log.appendAt(ago(38.5), `You have slain ${MOB}!`)
  log.appendAt(ago(17), `You have slain ${MOB}!`)
  const watch = `[data-testid="respawn-candidate"][data-respawn-mob="${MOB}"] [data-testid="respawn-watch"]`
  await page.click(watch, { timeout: 30_000 })
  await page.mouse.move(0, 0)
  const before = await settle(() => rowText(page, 'respawn-row'), (t) => /\dm \d\ds/.test(t), { timeoutMs: 30_000 })
  check('a clock in the zone you stayed in is one time', before !== '' && !RANGE.test(before), before)

  log.appendAt(ago(16), 'You have entered Cabilis.')
  log.appendAt(ago(6), `You have entered ${ZONE}.`)
  const after = await settle(() => rowText(page, 'respawn-row'), (t) => RANGE.test(t), { timeoutMs: 30_000 })
  check('after ten minutes out the clock is the earliest to the latest', RANGE.test(after), after)
  check('and the row says what the later time is for', after.includes('later if the zone was empty'), after)
  check('the range is drawn whole on one line', await clockWhole(page, 'respawn-row', 'respawn-clock'))
  if (overlay === null) return
  const over = await settle(() => rowText(overlay, 'respawn-overlay-row'), (t) => RANGE.test(t), { timeoutMs: 30_000 })
  check('the Respawn overlay draws the same range', RANGE.test(over) && over.includes('later if the zone was empty'), over)
  check('and draws it whole on one line', await clockWhole(overlay, 'respawn-overlay-row', 'respawn-overlay-clock'))
}
