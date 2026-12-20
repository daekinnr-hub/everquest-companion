/**
 * The Gear tab's 2026-08-25 review round, driven in a real window: the DROP COLUMNS chip and the
 * double-click FIT that must not drift. A module rather than more of
 * `gear.e2e.mts`, the gearColumnSteps.mts precedent: that file is at the repo's 400-code-line
 * factoring ceiling, and everything these steps need is already standing in the host spec.
 *
 * WHAT NEEDS A REAL APP HERE, given the unit tests own the arithmetic:
 *
 *   * THE NUMERIC TOKEN (`ac>=20`) was driven here until 2026-11-27. Which rows it keeps, blank
 *     cells included, is a value of `parseGearQuery` and the threshold predicate, pinned in
 *     `tests/gearQueryFilter.test.mts` ('parseGearQuery lifts threshold tokens out and leaves each
 *     run of words as one needle', 'a threshold filters on the SCALED number, and absent fails every
 *     operator (law 1)'); the search box's wiring is the host spec's search step (owner ruling).
 *   * THE CHIP toggles three sortable headers as ONE, and the table stays in its fitted layout either
 *     way for the derived column set (gearColumns.ts hands the trio's budget back, 2026-08-25).
 *   * THE FIT is a DOM measurement - a Range over text the ellipsis clips, a flex row's gaps, the
 *     cell's own computed padding - and it went wrong twice in ways no unit test can see: a
 *     measurement that read the column's CURRENT width fed itself its last answer, so every
 *     double-click grew (2026-08-15) and then shrank (the review's finding) the column. So the step
 *     double-clicks TWICE and demands the same width, and demands the name is no longer clipped.
 */
import type { Page } from 'playwright-core'
import { check, countOf, settle } from './appHarness.mjs'
import { typeAndSettle } from './gearColumnSteps.mjs'

const TABLE = '[data-testid="gear-table"]'
const DROPS_TOGGLE = '[data-testid="gear-drops-toggle"]'
const ZONE_HEADER = '[data-testid="gear-sort-zone"]'
const LEVEL_HEADER = '[data-testid="gear-sort-zoneLevel"]'
const MOB_HEADER = '[data-testid="gear-sort-mob"]'
const NAME_HEADER = 'th[data-col="name"]'
const NAME_GRIP = 'th[data-col="name"] [data-testid="gear-col-resize"]'
const THELVORN_KEY = 'thelvorn, blade of light'
const THELVORN_NAME = `[data-testid="gear-row"][data-item-key="${THELVORN_KEY}"] [data-testid="planner-donor-name"]`

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

/**
 * ZONE, LEVEL AND MOB IN THE COLUMNS PICKER TOO (owner, 2026-12-16), one state with the chip: unticking Level in the
 * picker takes one header; the chip then hides the other two, the picker shows all three unticked, and the chip draws
 * all three again.
 */
async function stepDropsInPicker(page: Page, trio: () => Promise<number>): Promise<void> {
  const option = (id: string): string => `[data-testid="gear-columns-option-${id}"]`
  const ticked = (): Promise<string> =>
    page.evaluate(() => ['zone', 'zoneLevel', 'mob'].map((id) => String(document.querySelector<HTMLInputElement>(`[data-testid="gear-columns-option-${id}"] input`)?.checked)).join(' '))
  const inPicker = async (step: () => Promise<void>): Promise<void> => {
    await page.click('[data-testid="gear-columns-toggle"]', { timeout: 15_000 })
    await page.waitForSelector(option('zone'), { timeout: 10_000 })
    await step()
    await page.keyboard.press('Escape')
    await until(async () => (await countOf(page, option('zone'))) === 0, 10_000)
  }
  await inPicker(async () => {
    check('the Columns picker lists Zone, Level and Mob, ticked while drawn', (await ticked()) === 'true true true', await ticked())
    await page.click(option('zoneLevel'), { timeout: 10_000 })
  })
  const one = await until(async () => (await trio()) === 2 && (await countOf(page, LEVEL_HEADER)) === 0, 10_000)
  check('unticking Level there takes only its column off', one, `${String(await trio())} drop headers`)
  await page.click(DROPS_TOGGLE, { timeout: 15_000 })
  check('the Drop columns chip then hides the rest', await until(async () => (await trio()) === 0, 10_000))
  await inPicker(async () => {
    check('and the picker shows all three unticked: one state', (await ticked()) === 'false false false', await ticked())
  })
  await page.click(DROPS_TOGGLE, { timeout: 15_000 })
  check('the chip draws all three again', await until(async () => (await trio()) === 3, 10_000), `${String(await trio())} headers`)
}

/** 1. THE DROP COLUMNS CHIP takes the Zone / Level / Mob trio off as one, and puts it back as one. */
export async function stepGearDropsToggle(page: Page): Promise<void> {
  const trio = async (): Promise<number> =>
    (await countOf(page, ZONE_HEADER)) + (await countOf(page, LEVEL_HEADER)) + (await countOf(page, MOB_HEADER))
  check('the trio is drawn by default - three sortable headers', (await trio()) === 3, `${String(await trio())} headers`)
  await page.click(DROPS_TOGGLE, { timeout: 15_000 })
  const gone = await until(async () => (await trio()) === 0, 15_000)
  check('switching Drop columns off removes all three headers at once', gone, `${String(await trio())} headers left`)
  // No width is stored by the chip: the table stays in its fitted layout (gearFit.ts, 2026-12-12).
  check('…and the table stays in its fitted layout with the trio off', (await page.getAttribute(TABLE, 'data-layout')) === 'fit')
  await page.click(DROPS_TOGGLE, { timeout: 15_000 })
  const back = await until(async () => (await trio()) === 3, 15_000)
  check('…and switching it on draws all three again', back, `${String(await trio())} headers`)
  await stepDropsInPicker(page, trio)
}

function nameWidth(page: Page): Promise<number> {
  return page.evaluate((sel) => Math.round((document.querySelector(sel) as HTMLElement | null)?.getBoundingClientRect().width ?? 0), NAME_HEADER)
}

/**
 * 2. DOUBLE-CLICK FITS THE ITEM COLUMN TO ITS CONTENT, AND A SECOND DOUBLE-CLICK LANDS ON THE
 * SAME NUMBER. Runs with the box narrowed to Thelvorn so the widest mounted name is a known one,
 * and hands the widths back to the automatic layout (Alt+double-click) - the picker steps that
 * follow read `data-layout` and would misread a stored width map as their own doing.
 */
export async function stepGearColumnFit(page: Page): Promise<void> {
  await typeAndSettle(page, 'thelvorn')
  const auto = await nameWidth(page)
  await page.dblclick(NAME_GRIP, { timeout: 15_000 })
  const pixels = await until(async () => (await page.getAttribute(TABLE, 'data-layout')) === 'pixel', 15_000)
  check('a double-click on the grip puts the table in stated pixels', pixels)
  const first = await nameWidth(page)
  check('…and the Item column moved to fit its content', first > 0 && first !== auto, `${String(auto)}px → ${String(first)}px`)
  const clipped = await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null
    return el === null ? -1 : el.scrollWidth - el.clientWidth
  }, THELVORN_NAME)
  check('…so the item name is no longer clipped (the fit measured the text, not the box)', clipped >= 0 && clipped <= 1, `overflow ${String(clipped)}px`)

  await page.dblclick(NAME_GRIP, { timeout: 15_000 })
  await until(async () => (await nameWidth(page)) !== 0, 5_000)
  const second = await nameWidth(page)
  check(
    'a SECOND double-click lands on the same width - the fit does not keep shrinking or growing',
    Math.abs(second - first) <= 1,
    `${String(first)}px then ${String(second)}px`
  )

  await page.dblclick(NAME_GRIP, { modifiers: ['Alt'], timeout: 15_000 })
  const restored = await until(async () => (await page.getAttribute(TABLE, 'data-layout')) === 'fit', 15_000)
  check('Alt+double-click hands every column back to the automatic layout', restored)
  await typeAndSettle(page, '')
}
