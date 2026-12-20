// questItemsSettledSteps.mts — Items needed says why a row has nothing left to do (owner 2026-12-17: "why are these
// items grey?", then "the dim is confusing, can we do more"). Run inside quests.e2e after stepLog: the hand-ticked
// Spider Venom Sac is done and the exported Glowing Sword Hilt is held, so the quest page has settled rows. The
// reasons themselves are pinned by tests/questsPlan.test.mts (questSettledWhy, questNeededFirst); this checks the
// tag and the order reach the table.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { shoot } from './questsSteps.mjs'

const TABLE = '[data-testid="quest-items-needed"]'

interface ItemsRead {
  /** per row in table order: settled or not, its tag's reason, its opacity */
  rows: { settled: boolean; why: string | null; opacity: number }[]
  /** the "Nothing left to get (N)" line's index among the table's rows, -1 when absent */
  line: number
  lineText: string
}

const readItems = (page: Page): Promise<ItemsRead> =>
  page.evaluate((t) => {
    const trs = [...document.querySelectorAll(`${t} tbody tr`)]
    const rows = trs
      .filter((tr) => tr.getAttribute('data-testid') === 'quest-still-row')
      .map((tr) => ({
        settled: tr.getAttribute('data-settled') === 'true',
        why: tr.querySelector('[data-testid="quest-still-settled"]')?.getAttribute('data-why') ?? null,
        opacity: Number(getComputedStyle(tr).opacity)
      }))
    const line = trs.findIndex((tr) => tr.getAttribute('data-testid') === 'quest-still-settled-line')
    return { rows, line, lineText: line < 0 ? '' : (trs[line]?.textContent ?? '') }
  }, TABLE)

export async function stepItemsSettled(page: Page): Promise<void> {
  await page.waitForSelector(TABLE, { timeout: 10_000 })
  const r = await settle(() => readItems(page), (x) => x.rows.some((row) => row.why === 'held'), { timeoutMs: 10_000 })
  check('Items needed tags a held row "enough" beside Have', r.rows.some((row) => row.why === 'held'), JSON.stringify(r.rows))
  check('every settled row carries its reason, and only settled rows do', r.rows.every((row) => row.settled === (row.why !== null)))
  const firstSettled = r.rows.findIndex((row) => row.settled)
  check('still-needed rows come first, settled rows after their own line', firstSettled > 0 && r.rows.slice(firstSettled).every((row) => row.settled) && r.line === firstSettled, `line=${String(r.line)} first=${String(firstSettled)}`)
  const count = r.rows.filter((row) => row.settled).length
  check('the line names how many are settled', r.lineText === `Nothing left to get (${String(count)})`, r.lineText)
  check('no row is faded', r.rows.every((row) => row.opacity === 1))
  await page.mouse.move(0, 0)
  await shoot(page, 'items-needed-settled', TABLE)
}
