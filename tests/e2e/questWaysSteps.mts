// One way to an item, the other on its box (owner 2026-12-16, the Monk Epic Quest: "we need to have optional questlines to
// get an item be not shown unless someone wants to do optional questlines"; "we could have just killed some dude for it").
// Steps of tests/e2e/quest-earlier.e2e.mts, over its staged export; the rules are tests/questsOtherWays.test.mts. Leaves the
// quest way picked: what comes after reads the robe's own steps.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { nodeSel } from './questsSteps.mjs'
import { capture, resize, type App } from './questEarlierShots.mjs'

const ROBE = 'i:robe of the lost circle'
const KILL = '[data-testid="quest-node-box"][data-key$="~or"]'
const OTHER = '[data-testid="quest-way-other"]'
const OPTIONAL = '[data-testid="quest-optional-steps"]'
const COUNT = '[data-testid="quest-steps-count"]'
/** The control on a step (owner 2026-12-18: "just put something on that step that says, show alternative option"). */
const SHOW_ONE = 'Show alternative option'

const has = (page: Page, sel: string): Promise<boolean> => page.evaluate((s) => document.querySelector(s) !== null, sel)
const text = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)
const tip = async (page: Page, sel: string): Promise<string> => (await page.getAttribute(sel, 'title')) ?? ''
const comes = (page: Page, sel: string, there: boolean): Promise<boolean> => settle(() => has(page, sel), (h) => h === there, { timeoutMs: 15_000 }).then((h) => h === there)
const stepsOf = async (page: Page): Promise<number> => Number(/of (\d+) steps/.exec(await text(page, COUNT))?.[1] ?? '0')

/** Every box clear of every other, and no line of words wider than its box. */
const overlaps = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>('[data-testid="quest-node-box"]')].map((b) => ({ key: b.dataset.key ?? '', r: b.getBoundingClientRect() }))
    return all.flatMap((a, i) => all.slice(i + 1).flatMap((b) => (a.r.right > b.r.left + 1 && b.r.right > a.r.left + 1 && a.r.bottom > b.r.top + 1 && b.r.bottom > a.r.top + 1 ? [`${a.key} / ${b.key}`] : [])))
  })

/** The default view's step count, and how many quest steps the kill box says it replaces. */
interface Default {
  steps: number
  replaced: number
}

async function stepDefault(app: App, page: Page): Promise<Default> {
  const words = await text(page, KILL)
  // How many steps the kill replaces moves with the page and its review (12 to 13 on 2026-12-18, when the written
  // Zephyl kill folded into the shortcut), so it is not pinned: it is read off the box, and every other place that
  // says it must say the same number, and the swap must add exactly those steps less the kill.
  const replaced = Number(/Replaces (\d+) quest steps/.exec(words)?.[1] ?? '0')
  check('the kill stands alone for the robe, and says what it replaces', words.startsWith('Kill Brother Zephyl') && replaced > 1 && words.includes('Faction hit unknown, /con first'), words)
  check('the other way is a blue chip under its box, "Show alternative option"', (await text(page, `${KILL} ${OTHER}`)) === SHOW_ONE, await text(page, `${KILL} ${OTHER}`))
  const route = await tip(page, `${KILL} ${OTHER}`)
  check('its hover names the route, with how far it is', new RegExp(`^Alternative: .+ make Robe of the Lost Circle \\((\\d+ of ${String(replaced)} steps done|${String(replaced)} steps)\\)\\n`).test(route), route)
  check('the steps bar has no note of it: the offer is on the step', !(await has(page, '[data-testid="quest-way-note"]')))
  check('the long way is not drawn', !(await has(page, nodeSel(ROBE))) && !(await has(page, nodeSel('q:Monk Headband Quests'))) && !(await has(page, nodeSel('q:Monk Sash Quests'))))
  const card = await text(page, '[data-testid="quest-next"][data-key$="~or"]')
  check('its Next card says so too, with the level and the spawn', card.includes('kill Brother Zephyl or Brother Qwinn') && card.includes(`Replaces ${String(replaced)} quest steps · level 61`) && card.includes('Brother Qwinn: Rare spawn'), card)
  await page.evaluate(() => document.querySelector('[data-testid="quest-next"]')?.scrollIntoView({ block: 'start' }))
  await capture(app, page, 'ways-next-1300', { still: true })
  check('no item of the long way is asked for', !(await text(page, '[data-testid="quest-items-needed"]')).includes('Silk Swatch'))
  await capture(app, page, 'ways-kill-1300')
  await page.click('[data-testid="quest-zones"]')
  await settle(() => overlaps(page), (o) => o.length === 0, { timeoutMs: 5_000 })
  check('a taller box covers no other with Group by zone', (await overlaps(page)).length === 0, (await overlaps(page)).join(', '))
  await capture(app, page, 'ways-kill-zones-1300')
  await page.click('[data-testid="quest-zones"]')
  return { steps: await stepsOf(page), replaced }
}

/** "Optional steps (N)": the Head shown to Deep and the robe's long way, only with the switch on; both are "optional" to
 *  the player (owner 2026-12-18). */
async function stepOptional(page: Page, { steps, replaced }: Default): Promise<void> {
  const count = 1 + replaced
  check(`"Optional steps (${String(count)})" in the steps bar, off`, (await text(page, OPTIONAL)) === `Optional steps (${String(count)})` && (await page.getAttribute(OPTIONAL, 'aria-pressed')) === 'false', await text(page, OPTIONAL))
  await page.click(OPTIONAL)
  const on = await settle(() => stepsOf(page), (n) => n > steps, { timeoutMs: 10_000 })
  const deep = await page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-node"] .qn-k')].some((k) => k.textContent === 'Give to Deep'))
  check('on: the steps are drawn and counted', deep && on === steps + count, `${String(steps)} -> ${String(on)}`)
  check('on: both ways to the robe are drawn, and no chip offers one', (await has(page, KILL)) && (await has(page, nodeSel(ROBE))) && !(await has(page, `${KILL} ${OTHER}`)))
  await page.click(OPTIONAL)
  check('off again', (await settle(() => stepsOf(page), (n) => n === steps, { timeoutMs: 10_000 })) === steps)
}

async function stepSwap(app: App, page: Page, { steps, replaced }: Default): Promise<void> {
  // from the step's panel, then back from the box
  await page.click(`${KILL} [data-testid="quest-node"] .qn-k`)
  await page.waitForSelector('[data-testid="quest-way-panel"]', { timeout: 10_000 })
  await capture(app, page, 'ways-kill-panel-1300')
  await page.click(`[data-testid="quest-way-panel"] ${OTHER}`)
  const there = await comes(page, nodeSel(ROBE), true)
  check('a press in the panel shows the quest way instead, and counts it', there && !(await has(page, KILL)) && (await stepsOf(page)) === steps + replaced - 1, `${String(steps)} + ${String(replaced)} - 1 -> ${String(await stepsOf(page))}`)
  check('the panel moves to the step that stands in its place', (await settle(() => page.getAttribute('[data-testid="quest-node-panel"]', 'data-key'), (k) => k === ROBE, { timeoutMs: 10_000 })) === ROBE)
  await page.keyboard.press('Escape')
  const box = `[data-testid="quest-node-box"][data-key="${ROBE}"]`
  check('its box offers the kill back, the same chip', (await text(page, `${box} ${OTHER}`)) === SHOW_ONE && (await tip(page, `${box} ${OTHER}`)).startsWith('Alternative: kill Brother Zephyl or Brother Qwinn\n'), await text(page, box))
  check('a taller box covers no other', (await overlaps(page)).length === 0, (await overlaps(page)).join(', '))
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'nearest', inline: 'center' }), box)
  await capture(app, page, 'ways-quest-1300')
  check('the steps bar has no note while the long way shows either', !(await has(page, '[data-testid="quest-way-note"]')))
  await page.click(`${box} ${OTHER}`)
  check('its chip goes back', (await comes(page, KILL, true)) && (await stepsOf(page)) === steps)
  await page.click('[data-testid="quest-mode-list"]')
  const row = '[data-testid="quest-list-row"]'
  check('the List has the same control beside the row', (await text(page, OTHER)) === SHOW_ONE && (await tip(page, OTHER)).includes(' make Robe of the Lost Circle (') && !(await has(page, `${row}[data-key="${ROBE}"]`)))
  await capture(app, page, 'ways-list-1300')
  await page.click(OTHER)
  check('and it works there', await comes(page, `${row}[data-key="${ROBE}"]`, true))
  await page.click('[data-testid="quest-mode-graph"]')
}

export async function stepWays(app: App, page: Page): Promise<void> {
  await resize(app, 1300, 1100)
  const shown = await stepDefault(app, page)
  await stepOptional(page, shown)
  await stepSwap(app, page, shown)
  await resize(app, 2300, 1500)
}

/** The quest on the page is in the plan, whatever the steps before left. */
async function ensurePlanned(page: Page): Promise<void> {
  const toggle = '[data-testid="quests-plan-toggle"]'
  await page.waitForSelector(toggle, { timeout: 15_000 })
  if (!(await text(page, toggle)).includes('In plan')) await page.click(toggle)
}

/** The plan with the epic and its headband quest, the kill shown: the quest stays, and says what it is optional for. The page
 *  open is the epic's, with the quest way picked. */
export async function stepPlanOptional(app: App, page: Page, openBand: () => Promise<boolean>): Promise<void> {
  await page.click(`[data-testid="quest-node-box"][data-key="${ROBE}"] ${OTHER}`)
  check('the kill is back', await comes(page, KILL, true))
  await ensurePlanned(page)
  if (!check('the headband quest opens', await openBand())) return
  await ensurePlanned(page)
  await page.click('[data-testid="quests-nav-plan"]')
  const chip = '[data-testid="quest-plan-optional"]'
  const said = await settle(() => text(page, chip), (t) => t !== '', { timeoutMs: 15_000 })
  check('the plan says the headband quest is optional, and why', said === 'optional for Monk Epic Quest' && (await page.getAttribute(chip, 'title')) === 'Optional for Monk Epic Quest: kill Brother Zephyl or Brother Qwinn instead', said)
  const box = '[data-testid="quest-node-box"][data-key="r:Monk Headband Quests"]'
  check('so does its last box', (await text(page, `${box} [data-testid="quest-way-optional"]`)) === 'Optional for Monk Epic Quest')
  await resize(app, 1300, 1100)
  await page.evaluate(() => document.querySelector('[data-testid="quest-plan"]')?.scrollIntoView({ block: 'start' }))
  await capture(app, page, 'ways-plan-1300', { still: true })
}

/** The Shaman Epic's first kill: one of four, one control for the other three, each press the next. */
export async function stepOneOf(app: App, page: Page): Promise<void> {
  await resize(app, 1300, 1100)
  const box = '[data-testid="quest-node-box"]:has([data-testid="quest-way-other"])'
  await page.waitForSelector(box, { timeout: 15_000 })
  check('the Shaman Epic asks one of its four first kills', /^Kill Capt Surestout.*Show alternative options \(3\)$/.test(await text(page, box)), await text(page, box))
  const said = await tip(page, `${box} ${OTHER}`)
  check('its hover lists the three, the next first', said.startsWith('Alternatives, in the order clicks show them:\n1. kill Blinde the Cutpurse'), said)
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center', inline: 'center' }), box)
  await capture(app, page, 'ways-shaman-1300', { still: true })
  await page.click(`${box} [data-testid="quest-node"] .qn-k`)
  const panel = `[data-testid="quest-way-panel"] ${OTHER}`
  check('its panel has the same one control', (await settle(() => text(page, panel), (t) => t !== '', { timeoutMs: 10_000 })) === 'Show alternative options (3)', await text(page, panel))
  await page.keyboard.press('Escape')
  await resize(app, 2300, 1500)
}
